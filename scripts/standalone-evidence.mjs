import { loadConfig, validateFocusedSpecs, planEvidence, executePlan } from 'focused-spec';
import { lstat, readFile, realpath, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { release } from 'node:os';
import { checks, sha256, targets } from './standalone-matrix.mjs';

const scope = 'standalone-binary-delivery';
const ids = [...checks.map(check => `PH-33.${check}`), 'PH-34.release-verified-matrix', 'PH-34.release-incomplete-matrix'];
const dockerId = 'PH-36.container-profile';
const [mode, input] = process.argv.slice(2);
try {
  const root = process.cwd();
  const { config, violations } = await loadConfig(root);
  if (!config || violations.length) throw Error(JSON.stringify(violations));
  const native = await validateFocusedSpecs(root, config, { strict: true });
  if (native.violations.length) throw Error(JSON.stringify(native.violations));
  const planned = await planEvidence(root, config, native.targetDocuments);
  if (!planned.plan || planned.violations.length) throw Error(JSON.stringify(planned.violations));
  const all = native.targetDocuments.flatMap(doc => doc.scenarios.map(s => ({ scope: doc.scope, id: s.id })));
  const docker = all.filter(s => s.id === dockerId);
  if (docker.length !== 1 || !['publish-dockerhub-image', 'current'].includes(docker[0].scope))
    throw Error('Docker candidate evidence partition is incomplete, stale or duplicated');
  const standalone = all.filter(s => s.scope === scope || ids.includes(s.id));
  const names = new Set(standalone.map(s => s.scope));
  if (names.size !== 1 || ![scope, 'current'].includes([...names][0]) ||
      standalone.length !== ids.length || !ids.every(id => standalone.filter(s => s.id === id).length === 1))
    throw Error('Standalone evidence partition is incomplete, stale or duplicated');
  const selectedScope = [...names][0];
  const isStandalone = (doc, s) => doc.scope === selectedScope && ids.includes(s.id);
  const { glibcVersionRuntime: glibc } = process.report.getReport().header;
  const host = { platform: process.platform, arch: process.arch, release: release(), ...(glibc && { glibc }) };
  let archive, build;
  if (mode === 'artifact' && input) {
    archive = resolve(input);
    if (!(await lstat(archive)).isFile() || await realpath(archive) !== archive) throw Error('Use an unaliased archive path');
    build = JSON.parse(await readFile(archive + '.json', 'utf8'));
    const target = Object.hasOwn(targets, build.target) && targets[build.target];
    if (!target || target.platform !== host.platform || target.arch !== host.arch || (host.platform === 'linux' && !glibc))
      throw Error('Artifact must run on its declared native target');
    if (build.name !== '@bamanoz/pilcrow' || build.artifact !== basename(archive) || !['candidate', 'preview'].includes(build.mode) ||
        build.acceptance !== 'not_run' || await sha256(archive) !== build.sha256) throw Error('Invalid standalone build receipt or digest');
    process.env.PILCROW_STANDALONE_ARCHIVE = archive;
  } else if (!['npm', 'gate'].includes(mode) || input) throw Error('Usage: standalone-evidence.mjs npm|gate|artifact [archive]');
  const documents = native.targetDocuments.flatMap(doc => {
    const scenarios = doc.scenarios.filter(s => mode === 'npm' ? !isStandalone(doc, s) && s.id !== dockerId :
      isStandalone(doc, s) && s.id.startsWith(mode === 'artifact' ? 'PH-33.' : 'PH-34.'));
    return scenarios.length ? [{ ...doc, scenarios }] : [];
  });
  const selected = await planEvidence(root, config, documents);
  if (!selected.plan || selected.violations.length) throw Error(JSON.stringify(selected.violations));
  const result = await executePlan(selected.plan);
  for (const s of result.scenarios) {
    console.log(`${s.status.toUpperCase()} ${s.scope}/${s.id}`);
    if (s.status !== 'PASS') console.error(JSON.stringify(s.evidence));
  }
  if (!result.success || !result.scenarios.length || result.scenarios.some(s => s.status !== 'PASS'))
    throw Error('Required exact evidence did not pass');
  if (archive && await sha256(archive) !== build.sha256) throw Error('Archive changed during qualification');
  if (archive && build.mode === 'candidate') {
    const { target, version, commit, artifact, sha256 } = build;
    const receipt = { result: 'passed', host, target, version, commit, artifact, sha256,
      checks: Object.fromEntries(checks.map(check => [check, 'passed'])) };
    if (result.scenarios.length !== checks.length || checks.some(check => !result.scenarios.some(s => s.id === `PH-33.${check}`)))
      throw Error('Missing acceptance results');
    await writeFile(archive + '.acceptance.json', JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
