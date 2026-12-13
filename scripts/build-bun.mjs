import { chmod, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const run = args => {
  const child = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (child.error) throw child.error;
  if (child.status !== 0) process.exit(child.status ?? 1);
};
run(['--no-env-file', './node_modules/typescript/bin/tsc', '--noEmit']);
await rm('dist', { recursive: true, force: true });
const entries = [];
async function scan(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await scan(path);
    else if (entry.isFile() && path.endsWith('.ts') && !path.endsWith('.d.ts')) entries.push(path);
  }
}
for (const dir of ['bin', 'src', 'test']) await scan(dir);
run(['build', '--no-bundle', '--target=bun', '--root=.', '--outdir=dist', ...entries]);
const cli = 'dist/bin/pilcrow.js';
await writeFile(cli, '#!/usr/bin/env -S bun --no-env-file\n' + await readFile(cli, 'utf8'));
await chmod(cli, 0o755);
