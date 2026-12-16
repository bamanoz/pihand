import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const targets = Object.freeze({
  'darwin-arm64': { platform: 'darwin', arch: 'arm64', format: 'tar.gz' },
  'linux-arm64-gnu': { platform: 'linux', arch: 'arm64', format: 'tar.gz' },
  'windows-x64': { platform: 'win32', arch: 'x64', format: 'zip' },
});
export const checks = Object.freeze(['standalone-cli', 'standalone-python']);
const name = '@bamanoz/pilcrow';
const windowsRuntimeExceptions = new Set(['0.6.0', '0.7.0']);
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const commitPattern = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
class Denial extends Error {}
function deny(reason) { throw new Denial(reason); }
export async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function file(path, missingReason) {
  try { if (!(await lstat(path)).isFile()) deny(missingReason); }
  catch { deny(missingReason); }
  return path;
}
async function receipt(path) {
  try { return JSON.parse(await readFile(await file(path, 'invalid_receipt'), 'utf8')); }
  catch { deny('invalid_receipt'); }
}
async function verifyBytes(root, artifact, sha) {
  const path = await file(join(root, artifact), 'artifact_missing');
  if (!digest(sha) || await sha256(path) !== sha) deny('digest_mismatch');
}
const token = value => typeof value === 'string' && /^[ -~]{1,120}$/.test(value);
export async function matrix(npmReceipt, standaloneDir) {
  const npmPath = resolve(npmReceipt), root = await realpath(standaloneDir).catch(() => deny('incomplete_matrix'));
  const npm = await receipt(npmPath);
  if (npm?.name !== name || !versionPattern.test(npm.version ?? '') || !commitPattern.test(npm.commit ?? '') ||
      !digest(npm.lockSha256) || npm.packer !== 'bun' || npm.artifact !== `bamanoz-pilcrow-${npm.version}.tgz` ||
      !Array.isArray(npm.installed) || npm.installed.length !== 2 || !['npm', 'bun'].every(v => npm.installed.includes(v)) ||
      !['bun', 'node', 'npm'].every(v => token(npm.tools?.[v]))) deny('invalid_npm_candidate');
  await verifyBytes(dirname(npmPath), npm.artifact, npm.sha256);
  const standalone = [];
  for (const [target, { platform, arch, format }] of Object.entries(targets)) {
    const artifact = `pilcrow-${npm.version}-${target}.${format}`;
    const build = await receipt(join(root, artifact + '.json'));
    if (build?.name !== name || build.version !== npm.version || build.commit !== npm.commit || build.lockSha256 !== npm.lockSha256 ||
        build.target !== target || build.artifact !== artifact || build.mode !== 'candidate' || build.acceptance !== 'not_run' ||
        !token(build.bun) || !npm.dependencies?.['@oh-my-pi/pi-natives'] || build.native !== npm.dependencies['@oh-my-pi/pi-natives']) deny('candidate_mismatch');
    if (target === 'windows-x64' && windowsRuntimeExceptions.has(npm.version)) {
      await verifyBytes(root, artifact, build.sha256);
      standalone.push({ target, artifact, sha256: build.sha256, toolchain: { bun: build.bun, native: build.native },
        evidence: { result: 'not_run', exception: `${npm.version}-windows-runtime` } });
      continue;
    }
    const evidence = await receipt(join(root, artifact + '.acceptance.json'));
    const required = platform === 'win32' ? [...checks, 'standalone-windows-restart'] : checks;
    if (evidence?.result !== 'passed' || evidence.target !== target || evidence.host?.platform !== platform || evidence.host?.arch !== arch ||
        !token(evidence.host.release) || (platform === 'linux' && !/^\d+\.\d+(?:\.\d+)?$/.test(evidence.host.glibc ?? '')) ||
        required.some(check => evidence.checks?.[check] !== 'passed')) deny('target_not_verified');
    if (evidence.version !== npm.version || evidence.commit !== npm.commit || evidence.artifact !== artifact || evidence.sha256 !== build.sha256) deny('evidence_mismatch');
    await verifyBytes(root, artifact, build.sha256);
    standalone.push({ target, artifact, sha256: build.sha256, toolchain: { bun: build.bun, native: build.native },
      evidence: { host: { platform, arch, release: evidence.host.release, ...(platform === 'linux' && { glibc: evidence.host.glibc }) },
        checks: Object.fromEntries(required.map(check => [check, 'passed'])) } });
  }
  return { schema: 1, name, version: npm.version, commit: npm.commit, lockSha256: npm.lockSha256,
    npm: { artifact: npm.artifact, sha256: npm.sha256, tools: { bun: npm.tools.bun, node: npm.tools.node, npm: npm.tools.npm }, installed: ['npm', 'bun'] }, standalone };
}
async function main(args) {
  const start = performance.now();
  let scratch, reservation;
  let outcome = 'success', reason;
  try {
    if (args.length !== 3) deny('usage');
    const [npm, archives, output] = args;
    const manifest = await matrix(npm, archives);
    const dest = resolve(output), parent = await realpath(dirname(dest));
    const lock = join(parent, '.pilcrow-matrix-' + manifest.version + '.lock');
    await mkdir(lock).catch(() => deny('output_exists'));
    reservation = lock;
    await lstat(dest).then(() => deny('output_exists'), error => { if (error.code !== 'ENOENT') throw error; });
    scratch = await mkdtemp(join(parent, '.pilcrow-matrix-'));
    const sums = manifest.standalone.map(a => `${a.sha256}  ${a.artifact}\n`).join('');
    await writeFile(join(scratch, 'SHA256SUMS'), sums, { flag: 'wx' });
    await writeFile(join(scratch, 'release.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
    await rename(scratch, dest); scratch = undefined;
    process.stdout.write(JSON.stringify(manifest) + '\n');
  } catch (error) {
    outcome = 'denied'; reason = error instanceof Denial ? error.message : 'input_unreadable';
    process.exitCode = 1;
  } finally {
    if (scratch) await rm(scratch, { recursive: true, force: true });
    if (reservation) await rm(reservation, { recursive: true, force: true });
    const common = { operation: 'release.standalone', invocation_id: randomUUID(), stage: 'standalone_matrix', outcome };
    const duration = performance.now() - start;
    for (const event of [
      { signal: 'span', ...common, duration_ms: duration, reason },
      { signal: 'metric', ...common, name: 'pilcrow_release_stages_total', value: 1 },
      { signal: 'metric', ...common, name: 'pilcrow_release_stage_duration_ms', value: duration },
      { signal: 'log', ...common, event: 'stage_finished', reason },
    ]) process.stderr.write(JSON.stringify(event) + '\n');
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main(process.argv.slice(2));
