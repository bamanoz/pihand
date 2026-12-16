import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';

const digest = value => typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.test(value);
const platforms = ['linux/arm64', 'linux/amd64'];
const imageManifestType = 'application/vnd.oci.image.manifest.v1+json';
const imageConfigType = 'application/vnd.oci.image.config.v1+json';
const source = 'https://github.com/bamanoz/pilcrow';
const hash = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex');

// The 0.7.0 gate checks these supplied OCI documents even for the child it
// does not run. Raw JSON strings preserve the bytes covered by each digest.
function verifyPlatformDocuments(candidate, version, revision) {
  const { manifest, image, manifestJson, configJson, platform } = candidate;
  if (typeof manifestJson !== 'string' || typeof configJson !== 'string' ||
      hash(manifestJson) !== manifest || hash(configJson) !== image) return false;
  try {
    const child = JSON.parse(manifestJson), config = JSON.parse(configJson);
    const labels = config?.config?.Labels;
    return child?.schemaVersion === 2 && child.mediaType === imageManifestType &&
      child.config?.mediaType === imageConfigType && child.config.digest === image &&
      child.config.size === Buffer.byteLength(configJson) && Array.isArray(child.layers) && child.layers.length > 0 &&
      child.layers.every(layer => digest(layer?.digest) && Number.isSafeInteger(layer.size) && layer.size > 0) &&
      config?.os + '/' + config?.architecture === platform && labels?.['org.opencontainers.image.source'] === source &&
      labels?.['org.opencontainers.image.version'] === version && labels?.['org.opencontainers.image.revision'] === revision;
  } catch {
    return false;
  }
}
const fail = reason => ({ outcome: 'blocked', reason });

// Inputs are operator evidence, not proof of registry state. This command never pushes.
export function assessRelease(evidence) {
  const { version, revision, archive, recipe, base, index, candidates, remote } = evidence ?? {};
  const release070 = version === '0.7.0';
  if ((!release070 && version !== '0.5.0') || !/^[a-f0-9]{40}$/.test(revision ?? '') || ![archive, recipe, base, index?.digest].every(digest)) {
    return fail('invalid-release-input');
  }
  if (!Array.isArray(candidates) || candidates.length !== platforms.length) return fail('incomplete-matrix');
  const verified = [];
  for (const platform of platforms) {
    const matching = candidates.filter(item => item?.platform === platform);
    if (matching.length !== 1) return fail('incomplete-matrix');
    const candidate = matching[0];
    const { manifest, image, acceptance } = candidate;
    if (!digest(manifest) || !digest(image) || verified.some(child => child.manifest === manifest || child.image === image)) {
      return fail('invalid-platform-digest');
    }
    if (release070 && !verifyPlatformDocuments(candidate, version, revision)) return fail('platform-identity-mismatch');
    if (release070 && platform === 'linux/amd64') {
      verified.push({ platform, manifest, image, runtime: { result: 'not_run', exception: '0.7.0-linux-amd64-runtime' } });
      continue;
    }
    if (acceptance?.result !== 'passed' || acceptance.native !== true || acceptance.enginePlatform !== platform || acceptance.platform !== platform ||
        acceptance.image !== image || acceptance.manifest !== manifest || acceptance.version !== version) {
      return fail('native-acceptance-missing-or-mismatched');
    }
    verified.push({ platform, manifest, image, runtime: { result: 'passed', native: true } });
  }
  let imageIndex;
  try {
    if (typeof index.json !== 'string' || hash(index.json) !== index.digest) return fail('index-digest-mismatch');
    imageIndex = JSON.parse(index.json);
  } catch {
    return fail('invalid-index');
  }
  if (imageIndex?.schemaVersion !== 2 || imageIndex.mediaType !== 'application/vnd.oci.image.index.v1+json' ||
      !Array.isArray(imageIndex.manifests) || imageIndex.manifests.length !== platforms.length ||
      !platforms.every((platform, i) => imageIndex.manifests.filter(m =>
        m?.mediaType === imageManifestType && m.digest === verified[i].manifest &&
        Number.isSafeInteger(m.size) && m.size > 0 &&
        (!release070 || m.size === Buffer.byteLength(candidates.find(child => child.platform === platform).manifestJson)) &&
        m.platform?.os + '/' + m.platform?.architecture === platform).length === 1)) {
    return fail('index-matrix-mismatch');
  }
  if (remote?.repository !== 'docker.io/valerysidorin/pilcrow' || remote.tag !== version || remote.authorized !== true ||
      remote.public !== true || remote.noPayment !== true) return fail('registry-not-qualified');
  const qualified = outcome => release070 ? { outcome, version, revision, archive, index: index.digest, platforms: verified } : { outcome };
  if (remote.state === 'present') return remote.digest === index.digest ? qualified('verify-existing') : fail('tag-conflict');
  if (remote.state !== 'absent') return fail('unknown-tag-state');
  if (remote.immutable !== true && remote.singleWriter !== true) return fail('concurrent-writer-not-controlled');
  return qualified('ready-for-explicit-publish');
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
