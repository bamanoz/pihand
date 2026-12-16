import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/standalone-matrix.mjs', import.meta.url));
const version = '1.2.3', commit = 'a'.repeat(40), lockSha256 = 'b'.repeat(64), native = '19.5.1';
const checksum = (value: string) => createHash('sha256').update(value).digest('hex');
async function inputs(t: TestContext, version = '1.2.3') {
  const root = await mkdtemp(join(process.env.PILCROW_TEST_TMPDIR ?? tmpdir(), 'pilcrow-matrix-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = join(root, 'archives');
  await mkdir(store);
  const json = (file: string, value: unknown) => writeFile(file, JSON.stringify(value));
  const npm = { name: '@bamanoz/pilcrow', version, commit, lockSha256, artifact: `bamanoz-pilcrow-${version}.tgz`, sha256: checksum('npm'),
    packer: 'bun', installed: ['npm', 'bun'], dependencies: { '@oh-my-pi/pi-natives': native }, tools: { bun: '1.4.4', node: '26.8.1', npm: '11.0.0' } };
  const npmReceipt = join(root, 'release.json');
  await Promise.all([json(npmReceipt, npm), writeFile(join(root, npm.artifact), 'npm')]);
  const entries = [];
  for (const [target, platform, arch, format] of [['darwin-arm64', 'darwin', 'arm64', 'tar.gz'],
    ['linux-arm64-gnu', 'linux', 'arm64', 'tar.gz'], ['windows-x64', 'win32', 'x64', 'zip']]) {
    const artifact = `pilcrow-${version}-${target}.${format}`, path = join(store, artifact), sha256 = checksum(target);
    const build = { name: npm.name, target, version, commit, lockSha256, artifact, sha256, native, bun: '1.4.4', mode: 'candidate', acceptance: 'not_run' };
    const evidence = { target, version, commit, artifact, sha256, result: 'passed',
      host: { platform, arch, release: 'fixture', ...(platform === 'linux' && { glibc: '2.41' }) },
      checks: { 'standalone-cli': 'passed', 'standalone-python': 'passed', ...(platform === 'win32' && { 'standalone-windows-restart': 'passed' }) }, private: 'PRIVATE_FIXTURE' };
    await Promise.all([writeFile(path, target), json(path + '.json', build), json(path + '.acceptance.json', evidence)]);
    entries.push({ build, evidence, path });
  }
  const dest = join(root, 'matrix');
  return { root, dest, store, npm, entries, json, run: () => spawnSync(process.execPath, [script, npmReceipt, store, dest],
    { cwd: root, encoding: 'utf8', timeout: 5000 }) };
}
function signals(stderr: string, outcome: string, reason?: string) {
  assert.doesNotMatch(stderr, /PRIVATE_FIXTURE|archives/);
  const rows = stderr.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(rows.map(row => row.signal), ['span', 'metric', 'metric', 'log']);
  assert.equal(new Set(rows.map(row => row.invocation_id)).size, 1);
  assert.ok(rows.every(row => row.invocation_id && row.stage === 'standalone_matrix' && row.outcome === outcome));
  assert.deepEqual(rows.map(row => row.reason), [reason, undefined, undefined, reason]);
  assert.equal(rows[1].value, 1);
  assert.ok(rows[0].duration_ms >= 0);
  assert.equal(rows[2].value, rows[0].duration_ms);
}

test('PH-34 complete standalone matrix records the exact release bytes', async t => {
  const f = await inputs(t);
  const before = await readdir(f.root);
  const run = f.run();
  assert.equal(run.status, 0, run.stderr);
  const manifest = JSON.parse(run.stdout);
  assert.deepEqual([manifest.version, manifest.commit, manifest.lockSha256], [version, commit, lockSha256]);
  assert.deepEqual([manifest.npm.artifact, manifest.npm.sha256], [f.npm.artifact, checksum('npm')]);
  assert.deepEqual(manifest.standalone.map((x: { target: string; artifact: string; sha256: string }) => [x.target, x.artifact, x.sha256]),
    f.entries.map(x => [x.build.target, x.build.artifact, checksum(x.build.target)]));
  assert.doesNotMatch(run.stdout, /PRIVATE_FIXTURE/);
  assert.deepEqual((await readdir(f.root)).filter(x => x !== 'matrix'), before);
  assert.deepEqual(JSON.parse(await readFile(join(f.dest, 'release.json'), 'utf8')), manifest);
  assert.equal(await readFile(join(f.dest, 'SHA256SUMS'), 'utf8'), f.entries.map(x => `${x.build.sha256}  ${x.build.artifact}\n`).join(''));
  signals(run.stderr, 'success');
  const excepted = await inputs(t, '0.7.0');
  const windows = excepted.entries.at(-1)!;
  await rm(windows.path + '.acceptance.json');
  const allowed = excepted.run();
  assert.equal(allowed.status, 0, allowed.stderr);
  const release = JSON.parse(allowed.stdout);
  assert.deepEqual([release.version, release.commit], ['0.7.0', commit]);
  assert.deepEqual(release.standalone.at(-1), { target: 'windows-x64', artifact: windows.build.artifact,
    sha256: windows.build.sha256, toolchain: { bun: '1.4.4', native },
    evidence: { result: 'not_run', exception: '0.7.0-windows-runtime' } });
  assert.match(await readFile(join(excepted.dest, 'SHA256SUMS'), 'utf8'), new RegExp(windows.build.sha256 + '  '));
  signals(allowed.stderr, 'success');
  signals(f.run().stderr, 'denied', 'output_exists');
  await writeFile(f.entries[0].path, 'changed');
  const changed = f.run();
  assert.equal(changed.status, 1, changed.stderr);
  assert.equal(changed.stdout, '');
  signals(changed.stderr, 'denied', 'digest_mismatch');
});

test('PH-34 incomplete standalone matrix cannot advance', async t => {
  const f = await inputs(t);
  const x = f.entries.at(-1)!;
  const path = x.path + '.acceptance.json';
  const denied = (reason: string) => {
    const run = f.run(); assert.equal(run.status, 1, run.stderr); assert.equal(run.stdout, ''); signals(run.stderr, 'denied', reason);
  };
  const before = await readdir(f.root);
  await rm(path); denied('invalid_receipt');
  for (const [patch, reason] of [[{ result: 'failed' }, 'target_not_verified'], [{ result: 'skipped' }, 'target_not_verified'],
    [{ checks: { ...x.evidence.checks, 'standalone-python': 'skipped' } }, 'target_not_verified'],
    [{ target: 'linux-arm64-gnu' }, 'target_not_verified'], [{ commit: 'c'.repeat(40) }, 'evidence_mismatch'],
    [{ version: '1.2.4' }, 'evidence_mismatch'], [{ sha256: 'e'.repeat(64) }, 'evidence_mismatch']] as const) {
    await f.json(path, { ...x.evidence, ...patch }); denied(reason);
  }
  await f.json(path, x.evidence);
  await rm(x.path); denied('artifact_missing');
  await writeFile(x.path, 'changed'); denied('digest_mismatch');
  assert.deepEqual(await readdir(f.root), before);

  const excepted = await inputs(t, '0.7.0');
  const [mac, linux, win] = excepted.entries;
  await rm(win.path + '.acceptance.json');
  const snapshot = await readdir(excepted.root);
  const deny070 = async (reason: string) => {
    const run = excepted.run();
    assert.equal(run.status, 1, run.stderr);
    assert.equal(run.stdout, '');
    signals(run.stderr, 'denied', reason);
    assert.deepEqual(await readdir(excepted.root), snapshot);
  };
  for (const entry of [mac, linux]) {
    await rm(entry.path + '.acceptance.json');
    await deny070('invalid_receipt');
    await excepted.json(entry.path + '.acceptance.json', entry.evidence);
  }
  await excepted.json(win.path + '.json', { ...win.build, commit: 'c'.repeat(40) });
  await deny070('candidate_mismatch');
  await excepted.json(win.path + '.json', win.build);
  await rm(win.path);
  await deny070('artifact_missing');
  await writeFile(win.path, 'different Windows ZIP');
  await deny070('digest_mismatch');

  const next = await inputs(t, '0.7.1');
  await rm(next.entries.at(-1)!.path + '.acceptance.json');
  const deniedNext = next.run();
  assert.equal(deniedNext.status, 1, deniedNext.stderr);
  assert.equal(deniedNext.stdout, '');
  signals(deniedNext.stderr, 'denied', 'invalid_receipt');
});

test('the historical 0.6.0 Windows runtime exception still preserves an untested archive in the matrix', async t => {
  const f = await inputs(t, '0.6.0');
  const win = f.entries.at(-1)!;
  await rm(win.path + '.acceptance.json');
  const run = f.run();
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(JSON.parse(run.stdout).standalone.at(-1).evidence,
    { result: 'not_run', exception: '0.6.0-windows-runtime' });
  await rm(win.path);
  const missing = f.run();
  assert.equal(missing.status, 1);
  signals(missing.stderr, 'denied', 'artifact_missing');
});
