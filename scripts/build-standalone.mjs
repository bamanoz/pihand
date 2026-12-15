import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, statfs, writeFile, link } from 'node:fs/promises';
import { join, resolve, relative, sep, isAbsolute } from 'node:path';

const targets = {
  'darwin-arm64': ['bun-darwin-arm64', 'darwin-arm64', 'tar.gz'],
  'linux-arm64-gnu': ['bun-linux-arm64', 'linux-arm64', 'tar.gz'],
  'windows-x64': ['bun-windows-x64-baseline', 'win32-x64', 'zip'],
};
const id = randomUUID();
const started = performance.now();
const [, , target, outputArg, addonArg, flag] = process.argv;
const targetLabel = Object.hasOwn(targets, target) ? target : 'unknown';
const log = (outcome, reason) => {
  const common = { operation: 'release.standalone', invocation_id: id, stage: 'standalone_build', target: targetLabel, outcome };
  const value = performance.now() - started;
  for (const event of [
    { signal: 'span', ...common, duration_ms: value, reason },
    { signal: 'metric', ...common, name: 'pilcrow_release_stages_total', value: 1 },
    { signal: 'metric', ...common, name: 'pilcrow_release_stage_duration_ms', value },
    { signal: 'log', ...common, event: 'stage_finished', reason },
  ]) process.stderr.write(JSON.stringify(event) + '\n');
};
const command = (cmd, args, cwd) => {
  const run = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`${cmd} failed: ${run.stderr || run.error || run.status}`);
  return run.stdout.trim();
};
const sha = async file => {
  const hash = createHash('sha256');
  for await (const chunk of Bun.file(file).stream()) hash.update(chunk);
  return hash.digest('hex');
};
let scratch;
let installed = [];
let reason = 'invalid_input';
try {
  if (targetLabel === 'unknown' || !outputArg || !addonArg || (flag !== undefined && flag !== '--preview') || process.argv.length > 6) {
    throw new Error('Usage: bun run build:standalone <darwin-arm64|linux-arm64-gnu|windows-x64> <existing-output-dir> <native-package-dir> [--preview]');
  }
  const root = await realpath(process.cwd());
  const output = await realpath(resolve(outputArg));
  const addonDir = await realpath(resolve(addonArg));
  const outside = relative(root, output);
  if (!outside || !(outside === '..' || outside.startsWith('..' + sep) || isAbsolute(outside))) throw new Error('Output must be outside the source checkout.');
  const commit = command('git', ['rev-parse', '--verify', 'HEAD^{commit}'], root);
  if (await realpath(command('git', ['rev-parse', '--show-toplevel'], root)) !== root) throw new Error('Run from the repository root.');
  const preview = flag === '--preview';
  const clean = () => command('git', ['status', '--porcelain=v1', '--untracked-files=all'], root) === '';
  if (!preview && !clean()) throw new Error('Commit or move aside local changes before building a release artifact.');
  const disk = await statfs(output);
  if (disk.bavail * disk.bsize < 2 * 1024 ** 3) throw new Error('Allow at least 2 GiB free in the output directory.');
  const manifest = JSON.parse(await readFile('package.json', 'utf8'));
  if (manifest.name !== '@bamanoz/pilcrow' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(manifest.version)) throw new Error('Invalid package identity.');
  const lockHash = await sha('bun.lock');
  const embeddedVersion = preview ? `${manifest.version}${manifest.version.includes('-') ? '.' : '-'}standalone.preview` : manifest.version;
  const [bunTarget, nativeTarget, format] = targets[target];
  const natives = JSON.parse(await readFile(join(addonDir, 'package.json'), 'utf8'));
  const npmNative = manifest.dependencies['@oh-my-pi/pi-natives'];
  if (natives.name !== `@oh-my-pi/pi-natives-${nativeTarget}` || natives.version !== npmNative) throw new Error('Native package must match the pinned OMP version and artifact target.');
  for (const dep of ['@earendil-works/pi-coding-agent', '@oh-my-pi/pi-natives', 'undici']) {
    const installedManifest = JSON.parse(await readFile(join('node_modules', dep, 'package.json'), 'utf8'));
    if (installedManifest.version !== manifest.dependencies[dep]) throw new Error(`Installed dependency does not match package.json: ${dep}`);
  }
  reason = 'compile_failed';
  scratch = await mkdtemp(join(output, '.pilcrow-compile-'));
  const bundle = join(scratch, 'bundle');
  await mkdir(bundle);
  const binary = target === 'windows-x64' ? 'pc.exe' : 'pc';
  const result = await Bun.build({ entrypoints: ['./bin/pilcrow.ts'], target: 'bun',
    // OMP's legacy extension host is not used by Pilcrow; Pi owns extension loading.
    external: ['omp-legacy-pi-modules'],
    define: { PILCROW_COMPILED_VERSION: JSON.stringify(embeddedVersion) },
    compile: { target: bunTarget, outfile: join(bundle, binary), autoloadDotenv: false, autoloadBunfig: false },
  });
  if (!result.success) throw new Error(result.logs.map(String).join('\n'));
  reason = 'assembly_failed';
  const pi = 'node_modules/@earendil-works/pi-coding-agent';
  const piAssets = join(bundle, 'pi-assets');
  await mkdir(piAssets);
  for (const [source, dest] of [
    ['package.json', 'package.json'], ['README.md', 'README.md'], ['CHANGELOG.md', 'CHANGELOG.md'], ['docs', 'docs'], ['examples', 'examples'], ['schemas', 'schemas'],
    ['dist/modes/interactive/theme', 'theme'], ['dist/modes/interactive/assets', 'assets'], ['dist/core/export-html', 'export-html'],
  ]) await cp(join(pi, source), join(piAssets, dest), { recursive: true });
  const ompVersionDir = join(bundle, 'omp-assets', npmNative);
  await mkdir(ompVersionDir, { recursive: true });
  await cp(join(addonDir, `pi_natives.${nativeTarget}.node`), join(ompVersionDir, `pi_natives.${nativeTarget}.node`));
  await cp('LICENSE', join(bundle, 'LICENSE'));
  for (const file of ['LICENSE', 'THIRD-PARTY-NOTICES.txt']) await cp(join(addonDir, file), join(bundle, `OMP-${file}`));
  await writeFile(join(bundle, 'README.txt'), `Pilcrow ${embeddedVersion} (${target})\n\nKeep the archive contents together. Run ${binary} directly. Bun is embedded.\n${preview ? 'Preview only: this build is not release-qualified.\n' : ''}`);
  const name = `pilcrow-${embeddedVersion}-${target}.${format}`;
  const archive = join(scratch, name);
  if (format === 'zip') command('zip', ['-q', '-r', archive, '.'], bundle);
  else command('tar', ['-czf', archive, '-C', bundle, '.'], scratch);
  const digest = await sha(archive);
  const receipt = { name: manifest.name, version: embeddedVersion, commit, target, artifact: name, sha256: digest,
    lockSha256: lockHash, bun: Bun.version, native: npmNative, mode: preview ? 'preview' : 'candidate', acceptance: 'not_run' };
  await writeFile(join(scratch, `${name}.sha256`), `${digest}  ${name}\n`);
  await writeFile(join(scratch, `${name}.json`), JSON.stringify(receipt, null, 2) + '\n');
  if ((!preview && !clean()) || command('git', ['rev-parse', '--verify', 'HEAD^{commit}'], root) !== commit || await sha('bun.lock') !== lockHash) throw new Error('Inputs changed during the build.');
  for (const file of [name, `${name}.sha256`, `${name}.json`]) {
    const dest = join(output, file);
    await link(join(scratch, file), dest);
    installed.push(dest);
  }
  installed = [];
  log('success');
  console.log(JSON.stringify(receipt));
} catch (error) {
  log('error', reason);
  console.error(`pilcrow standalone: ${error.message}`);
  process.exitCode = 1;
} finally {
  for (const file of installed) await rm(file, { force: true });
  if (scratch) await rm(scratch, { recursive: true, force: true });
}
