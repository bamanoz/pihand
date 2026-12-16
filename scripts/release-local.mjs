import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { arch, platform } from 'node:os';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const packageName = '@bamanoz/pilcrow';
const artifactBase = 'bamanoz-pilcrow';
const GiB = 1024 ** 3;
const publicRegistry = 'https://registry.npmjs.org/';
const publicPackage = manifest => manifest.private === false && manifest.license === 'MIT' &&
  manifest.publishConfig?.registry === publicRegistry && manifest.publishConfig?.access === 'public' &&
  Object.keys(manifest.publishConfig).length === 2;
// Stable releases and SemVer prereleases; build metadata is not a release identity.
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
class Refusal extends Error {
  constructor(reason, message) { super(message); this.reason = reason; }
}
const refuse = (reason, message) => { throw new Refusal(reason, message); };
const present = async path => lstat(path).then(() => true, e => {
  if (e.code === 'ENOENT') return false;
  throw e;
});
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const sourceEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  ['PATH', 'LANG', 'LC_ALL', 'SYSTEMROOT', 'COMSPEC'].includes(key)));
const spaceAt = async path => { const s = await statfs(path); return s.bavail * s.bsize; };

// The CLI always uses the real disk and real tools. The injectable disk/host seam
// allows a tiny, fully separate repository to exercise finalization in tests.
export async function release(argv, { freeBytes = spaceAt, host = platform(),
  stdout = process.stdout, stderr = process.stderr } = {}) {
  const id = randomUUID();
  let stage = 'preflight', started = performance.now(), stageOpen = true;
  let scratch, lock, child, interrupted;
  const signal = name => {
    interrupted ??= name;
    if (child?.pid) {
      const pid = child.pid;
      try { process.kill(-pid, name); } catch { child.kill(name); }
      const escalation = setTimeout(() => {
        try { process.kill(-pid, 'SIGKILL'); } catch {}
      }, 2000);
      escalation.unref();
      child.once('close', () => clearTimeout(escalation));
    }
  };
  const onInt = () => signal('SIGINT');
  const onTerm = () => signal('SIGTERM');
  process.once('SIGINT', onInt);
  process.once('SIGTERM', onTerm);
  const checkInterrupt = () => {
    if (interrupted) refuse('interrupted', 'Release interrupted.');
  };
  const emit = (outcome, reason) => {
    const common = { operation: 'release.local', invocation_id: id, stage, outcome };
    const timing = performance.now() - started;
    const detail = reason ? { reason } : {};
    for (const line of [{ signal: 'span', ...common, ...detail, duration_ms: timing },
      { signal: 'metric', ...common, name: 'pilcrow_release_stages_total', value: 1 },
      { signal: 'metric', ...common, name: 'pilcrow_release_stage_duration_ms', value: timing },
      { signal: 'log', ...common, ...detail, event: 'stage_finished' }]) stderr.write(JSON.stringify(line) + '\n');
    stageOpen = false;
  };
  const next = name => { checkInterrupt(); emit('success'); stage = name; stageOpen = true; started = performance.now(); };
  const run = async (cmd, args, cwd, env, { allowFailure = false, quiet = false } = {}) => {
    checkInterrupt();
    const result = await new Promise((ok, fail) => {
      const proc = spawn(cmd, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
      child = proc;
      let out = '', err = '';
      proc.stdout.setEncoding('utf8').on('data', chunk => { out += chunk; });
      proc.stderr.setEncoding('utf8').on('data', chunk => { err += chunk; });
      proc.once('error', fail);
      proc.once('close', code => ok({ code, out, err }));
    }).catch(() => refuse('command_failed', 'Could not start a required release command.')).finally(() => { child = undefined; });
    checkInterrupt();
    if (!allowFailure && result.code !== 0) {
      if (!quiet) stderr.write('--- release command output ---\n' + result.out + result.err + '\n--- end release command output ---\n');
      refuse('command_failed', 'A required release command failed.');
    }
    return result;
  };
  const plain = sourceEnv();
  const enough = async (path, min) => {
    if (await freeBytes(path) < min) refuse('disk_space', 'Insufficient free space for a release; allow at least 2 GiB before starting.');
  };
  const sha = async file => sha256(await readFile(file));
  try {
    const tagRequested = argv.includes('--tag');
    if (argv.length !== (tagRequested ? 3 : 2) || argv[0] !== '--output' || !argv[1] || argv[1].startsWith('-') ||
      (tagRequested && argv[2] !== '--tag')) refuse('usage', 'Usage: bun run release:local -- --output <existing-directory> [--tag]');
    const repo = await realpath(process.cwd());
    const output = await realpath(resolve(argv[1])).catch(() => refuse('output', 'The output directory must already exist.'));
    const gitEnv = { ...plain, HOME: process.env.HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME, GIT_TERMINAL_PROMPT: '0' };
    const git = (args, options) => run('git', args, repo, gitEnv, options);
    const status = async () => (await git(['status', '--porcelain=v1', '--untracked-files=all'])).out;
    const head = async () => (await git(['rev-parse', '--verify', 'HEAD^{commit}'], { allowFailure: true })).out.trim();
    if ((await git(['rev-parse', '--show-toplevel'])).out.trim() !== repo) refuse('source_root', 'Run from the repository root.');
    const rel = relative(repo, output);
    if (!rel || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel)) || !(await stat(output)).isDirectory())
      refuse('output', 'The output must be an existing directory outside the checkout.');
    const commit = await head();
    if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(commit)) refuse('no_head', 'No committed source revision.');
    if (await status()) refuse('dirty_source', 'The source checkout is dirty. Commit or move aside local changes first.');
    const manifest = await json(join(repo, 'package.json'));
    const lockfile = join(repo, 'bun.lock');
    if (!await present(lockfile)) refuse('manifest_version', 'Missing Bun release lock.');
    const lockSha256 = await sha(lockfile);
    const version = manifest.version;
    if (manifest.name !== packageName || typeof version !== 'string' ||
      version.trim() !== version || !semver.test(version)) refuse('manifest_version', 'Invalid package version.');
    const isPublic = publicPackage(manifest);
    if (manifest.private !== true && !isPublic)
      refuse('publication_metadata', 'Invalid public npm release metadata.');
    const tag = 'v' + version, dest = join(output, artifactBase + '-' + version);
    const tagExists = async () => (await git(['show-ref', '--verify', '--quiet', 'refs/tags/' + tag], { allowFailure: true })).code === 0;
    if (await tagExists()) refuse('tag_exists', 'That version tag already exists.');
    if (tagRequested && isPublic && !version.includes('-'))
      refuse('standalone_matrix_required', 'Create the npm candidate without --tag and verify the standalone matrix before creating a stable public tag.');
    if (await present(dest)) refuse('artifact_exists', 'That local artifact directory already exists.');
    if (host !== 'darwin') refuse('host', 'The full release evidence requires a macOS host.');
    await enough(output, 2 * GiB);
    const reservation = join(output, '.pilcrow-release-lock-' + version);
    await mkdir(reservation).catch(e => {
      if (e.code === 'EEXIST') refuse('release_locked', 'Another release owns this version in the output directory.');
      throw e;
    });
    lock = reservation;
    scratch = await mkdtemp(join(output, '.pilcrow-release-'));
    await writeFile(join(lock, 'owner.json'), JSON.stringify({ pid: process.pid, scratch }) + '\n', { flag: 'wx' });
    const source = join(scratch, 'source'), home = join(scratch, 'home'), tmp = join(scratch, 'tmp');
    const cache = join(scratch, 'cache'), bundle = join(scratch, 'artifact'), prefix = join(scratch, 'prefix');
    await Promise.all([source, home, tmp, cache, bundle, prefix].map(path => mkdir(path)));
    const env = { ...plain, HOME: home, USERPROFILE: home, TMPDIR: tmp, TMP: tmp, TEMP: tmp,
      XDG_CACHE_HOME: join(home, '.cache'), XDG_CONFIG_HOME: join(home, '.config'), XDG_DATA_HOME: join(home, '.local', 'share'),
      PI_OFFLINE: '1', OPENSPEC_TELEMETRY: '0', PILCROW_TEST_TMPDIR: tmp, npm_config_cache: join(cache, 'npm'), BUN_INSTALL_CACHE_DIR: join(cache, 'bun'), BUN_INSTALL: join(home, '.bun'), npm_config_userconfig: join(home, '.npmrc'),
      npm_config_globalconfig: join(home, 'global.npmrc'), npm_config_registry: publicRegistry,
      npm_config_audit: 'false', npm_config_fund: 'false', npm_config_update_notifier: 'false', npm_config_progress: 'false' };
    const cmd = (command, args, opts) => run(command, args, source, env, opts);
    const npm = (args, opts) => cmd('npm', args, opts);
    const bun = (args, opts) => cmd('bun', args, opts);
    const tool = async (name, args) => (await cmd(name, args, { quiet: true })).out.trim();
    const tools = { node: await tool('node', ['--version']), npm: await tool('npm', ['--version']), bun: await tool('bun', ['--version']),
      python: await tool('python3', ['--version']), expect: await tool('expect', ['-v']), git: await tool('git', ['--version']) };
    const atLeast = (text, minimum) => {
      const match = /^(\d+)\.(\d+)\.(\d+)/.exec(text);
      if (!match) return false;
      for (let i = 0; i < minimum.length; i++) {
        const component = Number(match[i + 1]);
        if (component !== minimum[i]) return component > minimum[i];
      }
      return true;
    };
    if (!atLeast(tools.bun, [1, 4, 4]) || !atLeast(tools.python.replace(/^Python /, ''), [3, 9, 0]))
      refuse('tools', 'Bun 1.4.4+ and Python 3.9+ are required.');

    next('source');
    const archive = join(scratch, 'source.tar');
    await git(['archive', '--format=tar', '--output=' + archive, commit]);
    await cmd('tar', ['-xf', archive]);
    await rm(archive);
    await enough(output, 1536 * 1024 ** 2);
    await bun(['install', '--frozen-lockfile', '--ignore-scripts', '--no-env-file', '--registry', publicRegistry]);
    if (await sha(join(source, 'bun.lock')) !== lockSha256) refuse('manifest_version', 'Bun install changed the release lock.');
    next('checks');
    for (const task of ['test', 'spec:validate', 'spec:verify', 'spec:runner-test']) await bun(['--no-env-file', 'run', task]);
    next('pack');
    const tarName = artifactBase + '-' + version + '.tgz';
    await bun(['pm', 'pack', '--ignore-scripts', '--destination', bundle]);
    const tarball = join(bundle, tarName);
    if (!await present(tarball)) refuse('artifact_identity', 'Bun pack did not produce the expected versioned artifact.');
    const archiveFiles = (await cmd('tar', ['-tf', tarball])).out.trimEnd().split('\n');
    const digest = await sha(tarball);
    const packaged = JSON.parse((await cmd('tar', ['-xOf', tarball, 'package/package.json'])).out);
    if (packaged.name !== packageName || packaged.version !== version ||
      Object.keys(packaged.bin ?? {}).length !== 1 || packaged.bin?.pc !== 'dist/bin/pilcrow.js' ||
      !archiveFiles.includes('package/' + packaged.bin.pc)) refuse('artifact_identity', 'The archive must install only pc.');

    if (isPublic ? (!publicPackage(packaged) || !archiveFiles.includes('package/LICENSE')) : packaged.private !== true)
      refuse('publication_metadata', 'Packed publication metadata or license does not match the release.');

    next('install_smoke');
    // The installed smoke loads only built-in Node modules and the compiled local fixture.
    // Drop the large source install and download cache before installing the tarball.
    await rm(join(source, 'node_modules'), { recursive: true, force: true });
    await rm(cache, { recursive: true, force: true });
    await enough(output, 1024 ** 3);
    const smoke = async installed => {
      for (const flag of ['--version', '-v']) {
        const reported = await cmd(installed, [flag]);
        if (reported.out !== version + '\n' || reported.err) refuse('installed_identity', 'Installed pc version did not match the artifact.');
      }
      if (!/^pc - Pilcrow\b/m.test((await cmd(installed, ['--help'])).out)) refuse('installed_help', 'Installed pc did not expose native help.');
      const { out } = await run('node', ['--test', '--test-reporter=tap', '--test-name-pattern=^release installed pc runs Bash and Eval$', 'dist/test/cli.test.js'], source,
        { ...env, PILCROW_BIN: installed, PILCROW_RELEASE_SMOKE: '1' });
      if (!/^# pass 1$/m.test(out) || !/^# skipped 0$/m.test(out)) refuse('installed_smoke', 'The exact installed smoke test did not pass.');
    };
    await npm(['install', '--global', '--prefix', prefix, '--include=optional', tarball]);
    await smoke(join(prefix, 'bin', 'pc'));
    await rm(prefix, { recursive: true, force: true });
    await bun(['install', '--global', '--ignore-scripts', '--no-env-file', '--registry', publicRegistry, tarball]);
    await smoke(join(env.BUN_INSTALL, 'bin', 'pc'));
    if (digest !== await sha(tarball)) refuse('artifact_digest', 'The packaged bytes changed during verification.');

    next('artifact');
    const dependencies = Object.fromEntries(Object.entries(manifest.dependencies ?? {}).sort(([a], [b]) => a.localeCompare(b)));
    await writeFile(join(bundle, 'SHA256SUMS'), digest + '  ' + tarName + '\n', { flag: 'wx' });
    await writeFile(join(bundle, 'release.json'), JSON.stringify({ name: packageName, version, commit,
      artifact: tarName, sha256: digest, host: { platform: host, arch: arch() }, tools, dependencies, lockSha256, packer: 'bun', installed: ['npm', 'bun'] }, null, 2) + '\n', { flag: 'wx' });
    if (await head() !== commit || await status()) refuse('source_changed', 'The source changed during the release.');
    if (await tagExists()) refuse('tag_exists', 'That version tag already exists.');
    if (await present(dest)) refuse('artifact_exists', 'That local artifact directory already exists.');
    checkInterrupt();
    await rename(bundle, dest);
    if (tagRequested) {
      next('tag');
      await git(['tag', '-a', tag, commit, '-m', 'pilcrow ' + version + '\n\nSHA-256: ' + digest]).catch(error => {
        stderr.write('Verified artifact retained, but the tag was not created.\n');
        throw error;
      });
    }
    emit('success');
    stdout.write(JSON.stringify({ version, commit, artifact: join(dest, tarName), sha256: digest, tag: tagRequested ? tag : null }) + '\n');
    return 0;
  } catch (e) {
    const reason = e instanceof Refusal ? e.reason : 'internal_error';
    if (stageOpen) emit(reason === 'interrupted' ? 'aborted' : e instanceof Refusal && stage === 'preflight' ? 'denied' : 'error', reason);
    stderr.write('pilcrow release: ' + (e instanceof Refusal ? e.message : 'An unexpected release error occurred.') + '\n');
    return interrupted === 'SIGINT' ? 130 : interrupted ? 143 : 1;
  } finally {
    try {
      if (scratch) await rm(scratch, { recursive: true, force: true });
      if (lock) await rm(lock, { recursive: true, force: true });
    } finally {
      process.removeListener('SIGINT', onInt);
      process.removeListener('SIGTERM', onTerm);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await release(process.argv.slice(2));
}
