import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/release-local.mjs', import.meta.url));
const cc = fileURLToPath(new URL('../../../cc/', import.meta.url));

const publicConfig = { registry: 'https://registry.npmjs.org/', access: 'public' };

async function repoFixture(t: TestContext, lockVersion = '0.1.1', publication?: { registry: string; access: string }) {
  const base = process.env.PILCROW_TEST_TMPDIR ?? (existsSync(join(cc, 'cc.yaml')) ? cc : tmpdir());
  const root = await realpath(await mkdtemp(join(base, '.pilcrow-release-test-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cwd = join(root, 'repo');
  const output = join(root, 'output');
  const bin = join(root, 'bin');
  await Promise.all([cwd, output, bin].map(p => mkdir(p)));
  const env = { PATH: [bin, dirname(process.execPath), process.env.PATH].join(delimiter), HOME: root,
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' };
  const git = (...args: string[]) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const packageText = JSON.stringify({ name: '@bamanoz/pilcrow', version: '0.1.1', private: !publication,
    ...(publication ? { license: 'MIT', publishConfig: publication } : {}), bin: { pc: 'dist/bin/pilcrow.js' } });
  await writeFile(join(cwd, 'package.json'), packageText);
  if (lockVersion === '0.1.1') await writeFile(join(cwd, 'bun.lock'), '{"lockfileVersion":2}\n');
  await writeFile(join(cwd, 'source.txt'), 'committed input\n');
  await writeFile(join(cwd, '.gitignore'), 'ignored.txt\n');
  git('init', '-q');
  git('config', 'user.name', 'Release fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  git('add', '.');
  if (publication) {
    await writeFile(join(cwd, 'LICENSE'), 'MIT fixture license text\n');
    git('add', 'LICENSE');
  }
  git('commit', '-qm', 'Fixture');
  const run = (tagged = true, controlled = false) => {
    const args = ['--output', output, ...(tagged ? ['--tag'] : [])];
    return spawnSync(process.execPath, controlled ? ['--input-type=module', '-e',
      'import { release } from ' + JSON.stringify(pathToFileURL(script).href) + ';' +
      'process.exitCode = await release(' + JSON.stringify(args) + ', { host: "darwin", freeBytes: async () => 4 * 1024 ** 3 });'] : [script, ...args],
    { cwd, env, encoding: 'utf8', timeout: 25_000 });
  };
  return { cwd, output, bin, git, run, packageText, npmTrace: join(root, 'npm-commands') };
}

function signals(stderr: string) {
  return stderr.split('\n').flatMap(line => {
    if (!line.startsWith('{')) return [];
    const record = JSON.parse(line);
    return record.operation === 'release.local' ? [record] : [];
  });
}

test('PH-20 dirty source cannot produce a local release or tag', async t => {
  const f = await repoFixture(t);
  await writeFile(join(f.cwd, 'source.txt'), 'modified tracked input\n');
  const result = f.run();
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, '');
  const records = signals(result.stderr);
  assert.deepEqual(records.map(r => r.signal), ['span', 'metric', 'metric', 'log']);
  assert.equal(new Set(records.map(r => r.invocation_id)).size, 1);
  assert.ok(records.every(r => r.stage === 'preflight' && r.outcome === 'denied'));
  assert.equal(records[0].reason, 'dirty_source');
  assert.equal(records[3].reason, 'dirty_source');
  assert.ok(records[0].duration_ms >= 0);
  assert.equal(records[1].name, 'pilcrow_release_stages_total');
  assert.equal(records[1].value, 1);
  assert.equal(records[2].name, 'pilcrow_release_stage_duration_ms');
  assert.equal(records[2].value, records[0].duration_ms);
  assert.deepEqual(await readdir(f.output), []);
  assert.equal(f.git('tag', '--list'), '');
});

test('release refuses mismatched metadata and preserves existing tags and output', async t => {
  const mismatch = await repoFixture(t, '0.1.0');
  assert.equal(signals(mismatch.run().stderr)[0].reason, 'manifest_version');
  assert.deepEqual(await readdir(mismatch.output), []);

  const f = await repoFixture(t);
  f.git('tag', '-am', 'Original tag', 'v0.1.1');
  const tagBefore = f.git('rev-parse', 'refs/tags/v0.1.1');
  assert.equal(signals(f.run().stderr)[0].reason, 'tag_exists');
  assert.equal(f.git('rev-parse', 'refs/tags/v0.1.1'), tagBefore);
  f.git('tag', '-d', 'v0.1.1');
  const artifact = join(f.output, 'bamanoz-pilcrow-0.1.1');
  await mkdir(artifact);
  await writeFile(join(artifact, 'keep'), 'keep\n');
  assert.equal(signals(f.run().stderr)[0].reason, 'artifact_exists');
  assert.equal(await readFile(join(artifact, 'keep'), 'utf8'), 'keep\n');
  assert.equal(f.git('tag', '--list'), '');
});

async function fixtureTools(f: Awaited<ReturnType<typeof repoFixture>>, fail = false, packedManifestOverride?: string) {
  const add = (name: string, body: string) => writeFile(join(f.bin, name), '#!/bin/sh\nset -eu\n' + body + '\n', { mode: 0o755 });
  await Promise.all([add('python3', 'printf "Python 3.13.7\n"'), add('expect', 'printf "expect version 5.45.4\n"')]);
  const shellLiteral = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
  await add('bun', `printf 'bun:%s\n' "$1" >> ${shellLiteral(f.npmTrace)}
case "$1" in
  --version) echo 1.4.4;;
  --no-env-file) test "$2" = run;;
  pm)
    test "$2" = pack; test "$3" = --ignore-scripts; test "$4" = --destination
    mkdir -p package/dist/bin
    ${packedManifestOverride === undefined ? 'cp package.json package/package.json' : "printf '%s' " + shellLiteral(packedManifestOverride) + ' > package/package.json'}
    if test -f LICENSE; then cp LICENSE package/LICENSE; fi
    printf '%s\n' '#!/bin/sh' 'case "$1" in --version|-v) echo 0.1.1;; --help) echo "pc - Pilcrow";; *) exit 8;; esac' > package/dist/bin/pilcrow.js
    chmod +x package/dist/bin/pilcrow.js
    tar -cf "$5/bamanoz-pilcrow-0.1.1.tgz" package;;
  install)
    if test "$2" = --global; then
      mkdir -p "$BUN_INSTALL/bin"
      cp package/dist/bin/pilcrow.js "$BUN_INSTALL/bin/pc"
    else
      test "$2" = --frozen-lockfile; test "$(cat source.txt)" = 'committed input'; test ! -e ignored.txt
      mkdir -p dist/test node_modules
      printf '%s\n' "require('node:test')('release installed pc runs Bash and Eval', () => { require('node:assert').ok(require('node:fs').existsSync(process.env.PILCROW_BIN)) })" > dist/test/cli.test.js
    fi;;
  *) exit 9;;
esac`);
  await add('npm', `printf 'npm:%s\n' "$1" >> ${shellLiteral(f.npmTrace)}
case "$1" in
  --version) echo 11.0.0;;
  install)
    ${fail ? 'exit 9;' : ''}
    test "$2" = --global; test "$3" = --prefix; test "$5" = --include=optional; test ! -e node_modules
    test -z "$(ls -A "$4")"
    tar -xf "$6" -C "$4"; mkdir "$4/bin"; cp "$4/package/dist/bin/pilcrow.js" "$4/bin/pc";;
  *) exit 9;;
esac`);
}

test('release finalizes an exact commit-bound artifact and annotated tag after smoke', async t => {
  const f = await repoFixture(t);
  await writeFile(join(f.cwd, 'ignored.txt'), 'not part of the release');
  await fixtureTools(f);
  const result = f.run(true, true);
  assert.equal(result.status, 0, result.stderr);
  const receipt = JSON.parse(result.stdout);
  const digest = createHash('sha256').update(await readFile(receipt.artifact)).digest('hex');
  const dest = join(f.output, 'bamanoz-pilcrow-0.1.1');
  assert.equal(receipt.sha256, digest);
  assert.equal(await readFile(join(dest, 'SHA256SUMS'), 'utf8'), digest + '  bamanoz-pilcrow-0.1.1.tgz\n');
  const manifest = JSON.parse(await readFile(join(dest, 'release.json'), 'utf8'));
  assert.equal(manifest.commit, f.git('rev-parse', 'HEAD'));
  assert.equal(manifest.version, '0.1.1');
  assert.equal(manifest.sha256, digest);
  assert.equal(f.git('cat-file', '-t', 'v0.1.1'), 'tag');
  assert.equal(f.git('rev-list', '-n1', 'v0.1.1'), manifest.commit);
  assert.match(f.git('tag', '-l', '-n9', 'v0.1.1'), new RegExp(digest));
  const logs = signals(result.stderr).filter(r => r.signal === 'log');
  assert.deepEqual(logs.map(r => r.stage), ['preflight', 'source', 'checks', 'pack', 'install_smoke', 'artifact', 'tag']);
  assert.ok(logs.every(r => r.outcome === 'success'));
  assert.deepEqual(await readdir(f.output), ['bamanoz-pilcrow-0.1.1']);
});

test('an installation failure discards the unverified artifact and leaves Git unchanged', async t => {
  const f = await repoFixture(t);
  await fixtureTools(f, true);
  const result = f.run(true, true);
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, '');
  const log = signals(result.stderr).filter(r => r.signal === 'log').at(-1);
  assert.equal(log.stage, 'install_smoke');
  assert.equal(log.outcome, 'error');
  assert.deepEqual(await readdir(f.output), []);
  assert.equal(f.git('tag', '--list'), '');
});


test('a stable public npm candidate cannot bypass the standalone matrix by tagging', async t => {
  const f = await repoFixture(t, '0.1.1', publicConfig);
  const result = f.run(true, true);
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, '');
  assert.equal(signals(result.stderr)[0].reason, 'standalone_matrix_required');
  assert.equal(f.git('tag', '--list'), '');
  assert.deepEqual(await readdir(f.output), []);
});

test('PH-22 public npm candidate is verified without publishing or tagging', async t => {
  const f = await repoFixture(t, '0.1.1', publicConfig);
  await fixtureTools(f);
  const result = f.run(false, true);
  assert.equal(result.status, 0, result.stderr);
  const receipt = JSON.parse(result.stdout);
  const dest = join(f.output, 'bamanoz-pilcrow-0.1.1');
  assert.equal(receipt.artifact, join(dest, 'bamanoz-pilcrow-0.1.1.tgz'));
  const digest = createHash('sha256').update(await readFile(receipt.artifact)).digest('hex');
  const artifactFile = (name: string) => execFileSync('tar', ['-xOf', receipt.artifact, 'package/' + name], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(artifactFile('package.json')), {
    name: '@bamanoz/pilcrow', version: '0.1.1', private: false, license: 'MIT',
    publishConfig: publicConfig, bin: { pc: 'dist/bin/pilcrow.js' },
  });
  assert.equal(artifactFile('LICENSE'), 'MIT fixture license text\n');
  const provenance = JSON.parse(await readFile(join(dest, 'release.json'), 'utf8'));
  assert.equal(provenance.name, '@bamanoz/pilcrow');
  assert.equal(provenance.commit, f.git('rev-parse', 'HEAD'));
  assert.equal(provenance.sha256, digest);
  assert.equal(receipt.sha256, digest);
  assert.equal(receipt.tag, null);
  assert.equal(f.git('tag', '--list'), '');
  assert.deepEqual((await readFile(f.npmTrace, 'utf8')).trim().split('\n'),
    ['npm:--version', 'bun:--version', 'bun:install', 'bun:--no-env-file', 'bun:--no-env-file', 'bun:--no-env-file', 'bun:--no-env-file', 'bun:pm', 'npm:install', 'bun:install']);
  assert.deepEqual(await readdir(f.output), ['bamanoz-pilcrow-0.1.1']);
});

test('release refuses an invalid public registry and drift in packed public metadata', async t => {
  const invalid = await repoFixture(t, '0.1.1', { ...publicConfig, registry: 'https://example.invalid/' });
  const denied = invalid.run(false, true);
  assert.equal(denied.status, 1, denied.stderr);
  assert.equal(signals(denied.stderr)[0].reason, 'publication_metadata');
  assert.deepEqual(await readdir(invalid.output), []);
  assert.equal(invalid.git('tag', '--list'), '');

  const drift = await repoFixture(t, '0.1.1', publicConfig);
  await fixtureTools(drift, false, JSON.stringify({ ...JSON.parse(drift.packageText), license: 'UNLICENSED' }));
  const rejected = drift.run(false, true);
  assert.equal(rejected.status, 1, rejected.stderr);
  const log = signals(rejected.stderr).filter(r => r.signal === 'log').at(-1);
  assert.equal(log.stage, 'pack');
  assert.equal(log.reason, 'publication_metadata');
  assert.deepEqual(await readdir(drift.output), []);
  assert.equal(drift.git('tag', '--list'), '');
});


test('release refuses scoped identity drift and an unexpected command in the archive', async t => {
  for (const drift of [{ name: 'invalid-package' }, { bin: { pc: 'dist/bin/pilcrow.js', extra: 'dist/bin/pilcrow.js' } }]) {
    const f = await repoFixture(t, '0.1.1', publicConfig);
    await fixtureTools(f, false, JSON.stringify({ ...JSON.parse(f.packageText), ...drift }));
    const result = f.run(false, true);
    assert.equal(result.status, 1, result.stderr);
    const log = signals(result.stderr).filter(r => r.signal === 'log').at(-1);
    assert.equal(log.stage, 'pack');
    assert.equal(log.reason, 'artifact_identity');
    assert.deepEqual(await readdir(f.output), []);
    assert.equal(f.git('tag', '--list'), '');
  }
});
