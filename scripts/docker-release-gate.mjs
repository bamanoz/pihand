import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';

const digest = value => typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.test(value);
const platforms = ['linux/arm64', 'linux/amd64'];
const fail = reason => ({ outcome: 'blocked', reason });

// Inputs are operator evidence, not proof of registry state. This command never pushes.
export function assessRelease(evidence) {
  const { version, revision, archive, recipe, base, index, candidates, remote } = evidence ?? {};
  if (version !== '0.5.0' || !/^[a-f0-9]{40}$/.test(revision ?? '') || ![archive, recipe, base, index?.digest].every(digest)) {
    return fail('invalid-release-input');
  }
  if (!Array.isArray(candidates) || candidates.length !== platforms.length) return fail('incomplete-matrix');
  const manifests = [];
  for (const platform of platforms) {
    const matching = candidates.filter(item => item?.platform === platform);
    if (matching.length !== 1) return fail('incomplete-matrix');
    const { manifest, image, acceptance } = matching[0];
    if (!digest(manifest) || !digest(image) || manifests.includes(manifest)) return fail('invalid-platform-digest');
    manifests.push(manifest);
    if (acceptance?.result !== 'passed' || acceptance.native !== true || acceptance.enginePlatform !== platform || acceptance.platform !== platform ||
        acceptance.image !== image || acceptance.manifest !== manifest || acceptance.version !== version) {
      return fail('native-acceptance-missing-or-mismatched');
    }
  }
  let imageIndex;
  try {
    if (typeof index.json !== 'string' || 'sha256:' + createHash('sha256').update(index.json).digest('hex') !== index.digest) return fail('index-digest-mismatch');
    imageIndex = JSON.parse(index.json);
  } catch {
    return fail('invalid-index');
  }
  if (imageIndex?.schemaVersion !== 2 || imageIndex.mediaType !== 'application/vnd.oci.image.index.v1+json' ||
      !Array.isArray(imageIndex.manifests) || imageIndex.manifests.length !== platforms.length ||
      !platforms.every((platform, i) => imageIndex.manifests.filter(m =>
        m?.mediaType === 'application/vnd.oci.image.manifest.v1+json' && m.digest === manifests[i] &&
        Number.isSafeInteger(m.size) && m.size > 0 && m.platform?.os + '/' + m.platform?.architecture === platform).length === 1)) {
    return fail('index-matrix-mismatch');
  }
  if (remote?.repository !== 'docker.io/valerysidorin/pilcrow' || remote.tag !== version || remote.authorized !== true ||
      remote.public !== true || remote.noPayment !== true) return fail('registry-not-qualified');
  if (remote.state === 'present') return remote.digest === index.digest ? { outcome: 'verify-existing' } : fail('tag-conflict');
  if (remote.state !== 'absent') return fail('unknown-tag-state');
  if (remote.immutable !== true && remote.singleWriter !== true) return fail('concurrent-writer-not-controlled');
  return { outcome: 'ready-for-explicit-publish' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const started = performance.now();
  let result;
  try {
    if (process.argv.length !== 3) throw new Error('one evidence file required');
    result = assessRelease(JSON.parse(await readFile(process.argv[2], 'utf8')));
  } catch {
    result = fail('invalid-evidence-file');
  }
  console.log(JSON.stringify({ runId: randomUUID(), stage: 'conflict-preflight', elapsedMs: Math.round(performance.now() - started), ...result }));
  if (result.outcome === 'blocked') process.exitCode = 1;
}
