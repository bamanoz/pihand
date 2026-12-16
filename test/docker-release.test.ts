import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const gate = fileURLToPath(new URL('../../scripts/docker-release-gate.mjs', import.meta.url));
const sha = (c: string) => 'sha256:' + c.repeat(64);
const platforms = ['linux/arm64', 'linux/amd64'];
function evidence() {
  const json = JSON.stringify({ schemaVersion: 2, mediaType: 'application/vnd.oci.image.index.v1+json',
    manifests: platforms.map((platform, i) => ({ mediaType: 'application/vnd.oci.image.manifest.v1+json',
      digest: sha(String(i + 2)), size: 1300, platform: { os: 'linux', architecture: platform.split('/')[1] } })) });
  return { version: '0.5.0', revision: '2'.repeat(40), archive: sha('a'), recipe: sha('b'), base: sha('c'),
    index: { json, digest: 'sha256:' + createHash('sha256').update(json).digest('hex') },
    candidates: platforms.map((platform, i) => {
      const image = sha(String(i)), manifest = sha(String(i + 2));
      return { platform, image, manifest, acceptance: { image, manifest, platform, version: '0.5.0', native: true, enginePlatform: platform, result: 'passed' } };
    }), remote: { repository: 'docker.io/valerysidorin/pilcrow', tag: '0.5.0', authorized: true, public: true, noPayment: true,
      state: 'absent', digest: '', immutable: false, singleWriter: true } };
}
const hash = (json: string) => 'sha256:' + createHash('sha256').update(json).digest('hex');
const manifestType = 'application/vnd.oci.image.manifest.v1+json';
const configType = 'application/vnd.oci.image.config.v1+json';
const smoke = fileURLToPath(new URL('../../scripts/docker-release-smoke.mjs', import.meta.url));
function evidence070() {
  const previous = evidence();
  const version = '0.7.0', revision = 'd'.repeat(40);
  const candidates = platforms.map((platform, i) => {
    const configJson = JSON.stringify({ os: 'linux', architecture: platform.split('/')[1], config: { Labels: {
      'org.opencontainers.image.source': 'https://github.com/bamanoz/pilcrow',
      'org.opencontainers.image.version': version, 'org.opencontainers.image.revision': revision,
    } } });
    const image = hash(configJson);
    const manifestJson = JSON.stringify({ schemaVersion: 2, mediaType: manifestType,
      config: { mediaType: configType, digest: image, size: Buffer.byteLength(configJson) },
      layers: [{ mediaType: 'application/vnd.oci.image.layer.v1.tar+gzip', digest: sha(String(i + 6)), size: 123 }] });
    const manifest = hash(manifestJson);
    return { platform, image, manifest, configJson, manifestJson, acceptance: i === 0 ?
      { image, manifest, platform, version, native: true, enginePlatform: platform, result: 'passed' } : undefined };
  });
  const json = JSON.stringify({ schemaVersion: 2, mediaType: 'application/vnd.oci.image.index.v1+json',
    manifests: candidates.map(({ manifest, manifestJson, platform }) => ({ mediaType: manifestType,
      digest: manifest, size: Buffer.byteLength(manifestJson), platform: { os: 'linux', architecture: platform.split('/')[1] } })) });
  return { ...previous, version, revision, candidates, index: { json, digest: hash(json) }, remote: { ...previous.remote, tag: version } };
}
function assess(value: unknown) {
  const result = execFileSync(process.execPath, ['--input-type=module', '-e',
    'import { assessRelease } from ' + JSON.stringify(pathToFileURL(gate).href) + ';' +
    'console.log(JSON.stringify(assessRelease(JSON.parse(process.argv[1]))))', JSON.stringify(value)], { encoding: 'utf8' });
  return JSON.parse(result);
}

test('PH-35 gate denies unsafe Docker Hub promotion and reports the preflight failure', async t => {
  const base = evidence();
  assert.deepEqual(assess(base), { outcome: 'ready-for-explicit-publish' });
  assert.equal(assess({ ...base, index: { ...base.index, digest: sha('e') } }).reason, 'index-digest-mismatch');
  const wrongIndex = base.index.json.replace('"amd64"', '"s390x"');
  assert.equal(assess({ ...base, index: { json: wrongIndex, digest: 'sha256:' + createHash('sha256').update(wrongIndex).digest('hex') } }).reason, 'index-matrix-mismatch');
  const wrongPlatform = evidence(); wrongPlatform.candidates[1].acceptance.enginePlatform = 'linux/arm64';
  assert.equal(assess(wrongPlatform).reason, 'native-acceptance-missing-or-mismatched');
  const incomplete = evidence(); incomplete.candidates.pop();
  assert.equal(assess(incomplete).reason, 'incomplete-matrix');
  const emulated = evidence(); emulated.candidates[1].acceptance.native = false;
  assert.equal(assess(emulated).reason, 'native-acceptance-missing-or-mismatched');
  const mismatched = evidence(); mismatched.candidates[1].acceptance.manifest = sha('e');
  assert.equal(assess(mismatched).reason, 'native-acceptance-missing-or-mismatched');
  assert.equal(assess({ ...base, remote: { ...base.remote, authorized: false } }).reason, 'registry-not-qualified');
  assert.equal(assess({ ...base, remote: { ...base.remote, state: 'unknown' } }).reason, 'unknown-tag-state');
  assert.equal(assess({ ...base, remote: { ...base.remote, state: 'present', digest: sha('e') } }).reason, 'tag-conflict');
  assert.equal(assess({ ...base, remote: { ...base.remote, state: 'present', digest: base.index.digest } }).outcome, 'verify-existing');
  assert.equal(assess({ ...base, remote: { ...base.remote, singleWriter: false } }).reason, 'concurrent-writer-not-controlled');
  const candidate = evidence070();
  const [arm, amd] = candidate.candidates;
  const replace = (index: number, patch: Partial<typeof amd>) => ({ ...candidate,
    candidates: candidate.candidates.map((child, i) => i === index ? { ...child, ...patch } : child) });
  assert.equal(assess({ ...candidate, candidates: [arm] }).reason, 'incomplete-matrix');
  assert.equal(assess(replace(1, { manifestJson: undefined })).reason, 'platform-identity-mismatch');
  assert.equal(assess(replace(1, { image: sha('f') })).reason, 'platform-identity-mismatch');
  assert.equal(assess(replace(1, { configJson: amd.configJson + '\n' })).reason, 'platform-identity-mismatch');
  assert.equal(assess({ ...candidate, revision: 'c'.repeat(40) }).reason, 'platform-identity-mismatch');
  assert.equal(assess(replace(0, { acceptance: undefined })).reason, 'native-acceptance-missing-or-mismatched');
  assert.equal(assess(replace(0, { acceptance: { ...arm.acceptance!, image: sha('f') } })).reason, 'native-acceptance-missing-or-mismatched');
  assert.equal(assess(replace(0, { acceptance: { ...arm.acceptance!, native: false } })).reason, 'native-acceptance-missing-or-mismatched');
  assert.equal(assess({ ...candidate, remote: { ...candidate.remote, state: 'unknown' } }).reason, 'unknown-tag-state');
  assert.equal(assess({ ...candidate, remote: { ...candidate.remote, state: 'present', digest: sha('e') } }).reason, 'tag-conflict');
  const result = spawnSync(process.execPath, [gate], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  const log = JSON.parse(result.stdout);
  assert.equal(log.stage, 'conflict-preflight');
  assert.equal(log.reason, 'invalid-evidence-file');
  assert.match(log.runId, /^[a-f0-9-]+$/);
  assert.ok(log.elapsedMs >= 0);
  const root = await mkdtemp(join(process.env.PILCROW_TEST_TMPDIR ?? tmpdir(), 'pilcrow-docker-gate-denial-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'evidence.json');
  await writeFile(file, JSON.stringify(replace(1, { configJson: amd.configJson + '\n' })));
  const denied = spawnSync(process.execPath, [gate, file], { encoding: 'utf8', timeout: 5000 });
  assert.equal(denied.status, 1, denied.stdout);
  const blocked = JSON.parse(denied.stdout);
  assert.equal(blocked.stage, 'conflict-preflight');
  assert.equal(blocked.outcome, 'blocked');
  assert.equal(blocked.reason, 'platform-identity-mismatch');
  assert.match(blocked.runId, /^[a-f0-9-]+$/);
  assert.ok(blocked.elapsedMs >= 0);
  assert.equal(blocked.platforms, undefined);
});

test('PH-35 qualifies both exact 0.7.0 Docker children without an amd64 runtime pass', async t => {
  const root = await mkdtemp(join(process.env.PILCROW_TEST_TMPDIR ?? tmpdir(), 'pilcrow-docker-gate-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixture = evidence070();
  const file = join(root, 'evidence.json');
  await writeFile(file, JSON.stringify(fixture));
  const run = spawnSync(process.execPath, [gate, file], { encoding: 'utf8', timeout: 5000 });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  const { runId, elapsedMs, stage, ...receipt } = JSON.parse(run.stdout);
  assert.equal(stage, 'conflict-preflight');
  assert.match(runId, /^[a-f0-9-]+$/);
  assert.ok(elapsedMs >= 0);
  assert.deepEqual(receipt, { outcome: 'ready-for-explicit-publish', version: '0.7.0',
    revision: fixture.revision, archive: fixture.archive, index: fixture.index.digest,
    platforms: fixture.candidates.map(({ platform, image, manifest }, i) => ({ platform, image, manifest, runtime: i === 0 ?
      { result: 'passed', native: true } : { result: 'not_run', exception: '0.7.0-linux-amd64-runtime' } })) });
  const other = { ...fixture, version: '0.7.1', remote: { ...fixture.remote, tag: '0.7.1' } };
  assert.deepEqual(assess(other), { outcome: 'blocked', reason: 'invalid-release-input' });
  assert.deepEqual(assess({ ...fixture, remote: { ...fixture.remote, state: 'present', digest: fixture.index.digest } }),
    { ...receipt, outcome: 'verify-existing' });
});

test('the 0.7.0 Docker smoke blocks a nonmatching engine before inspecting or running the image', { skip: process.platform === 'win32' }, async t => {
  const root = await mkdtemp(join(process.env.PILCROW_TEST_TMPDIR ?? tmpdir(), 'pilcrow-docker-engine-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'docker'), `#!/bin/sh
[ "$3" = info ] || exit 29
printf '%s\\n' '{"OSType":"linux","Architecture":"x86_64"}'
`, { mode: 0o700 });
  const run = spawnSync(process.execPath, [smoke, 'fixture-context', 'linux/arm64', sha('1'), root, '0.7.0'],
    { encoding: 'utf8', timeout: 5000, env: { ...process.env, PATH: root + delimiter + process.env.PATH } });
  assert.equal(run.status, 1, run.stderr);
  const logs = run.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(logs.map(log => [log.stage, log.outcome, log.reason]), [
    ['native-engine-check', 'blocked', 'native-engine-platform-mismatch'], ['cleanup', 'passed', undefined],
  ]);
});

// Deliberately opt in: neither the regular suite nor discovery should contact Docker.
test('PH-36 exact native Docker candidate retains the mounted profile', { timeout: 150_000 }, t => {
  const args = [process.env.PILCROW_DOCKER_TEST_CONTEXT, process.env.PILCROW_DOCKER_TEST_PLATFORM,
    process.env.PILCROW_DOCKER_TEST_IMAGE, process.env.PILCROW_DOCKER_TEST_SCRATCH];
  if (args.every(value => !value)) return t.skip('exact native Docker candidate not selected');
  assert.ok(args.every((value): value is string => !!value), 'all four Docker test inputs are required');
  const version = process.env.PILCROW_DOCKER_TEST_VERSION ?? '0.5.0';
  const result = spawnSync(process.execPath, [smoke, ...args, version], { encoding: 'utf8', timeout: 130_000 });
  assert.equal(result.status, 0, result.stdout);
  const reports = result.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(reports.map(log => [log.stage, log.outcome]), ['native-engine-check', 'image-config',
    'workspace-and-provider', 'replacement-resume', 'default-startup', 'cleanup'].map(stage => [stage, 'passed']));
  assert.ok(reports.every(log => log.platform === args[1] && log.image === args[2] && log.runId === reports[0].runId));
});
