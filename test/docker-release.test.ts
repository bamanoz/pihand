import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import test from 'node:test';
import { createHash } from 'node:crypto';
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
function assess(value: unknown) {
  const result = execFileSync(process.execPath, ['--input-type=module', '-e',
    'import { assessRelease } from ' + JSON.stringify(pathToFileURL(gate).href) + ';' +
    'console.log(JSON.stringify(assessRelease(JSON.parse(process.argv[1]))))', JSON.stringify(value)], { encoding: 'utf8' });
  return JSON.parse(result);
}

test('PH-35 gate denies unsafe Docker Hub promotion and reports the preflight failure', () => {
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
  const result = spawnSync(process.execPath, [gate], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  const log = JSON.parse(result.stdout);
  assert.equal(log.stage, 'conflict-preflight');
  assert.equal(log.reason, 'invalid-evidence-file');
  assert.match(log.runId, /^[a-f0-9-]+$/);
  assert.ok(log.elapsedMs >= 0);
});

// Deliberately opt in: neither the regular suite nor discovery should contact Docker.
test('PH-36 exact native Docker candidate retains the mounted profile', { timeout: 150_000 }, t => {
  const args = [process.env.PILCROW_DOCKER_TEST_CONTEXT, process.env.PILCROW_DOCKER_TEST_PLATFORM,
    process.env.PILCROW_DOCKER_TEST_IMAGE, process.env.PILCROW_DOCKER_TEST_SCRATCH];
  if (args.every(value => !value)) return t.skip('exact native Docker candidate not selected');
  assert.ok(args.every((value): value is string => !!value), 'all four Docker test inputs are required');
  const smoke = fileURLToPath(new URL('../../scripts/docker-release-smoke.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [smoke, ...args, '0.5.0'], { encoding: 'utf8', timeout: 130_000 });
  assert.equal(result.status, 0, result.stdout);
  const reports = result.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(reports.map(log => [log.stage, log.outcome]), ['native-engine-check', 'image-config',
    'workspace-and-provider', 'replacement-resume', 'default-startup', 'cleanup'].map(stage => [stage, 'passed']));
  assert.ok(reports.every(log => log.platform === args[1] && log.image === args[2] && log.runId === reports[0].runId));
});
