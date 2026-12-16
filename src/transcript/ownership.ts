import { spawnSync } from 'node:child_process';
import { closeSync, constants, fstatSync, lstatSync, mkdtempSync, openSync, opendirSync, readFileSync,
  readSync, rmSync, rmdirSync, statSync, unlinkSync, writeFileSync, type Stats } from 'node:fs';
import { join } from 'node:path';
import type { Diagnostics } from '../diagnostics.js';

const kinds = {
  draft: { prefix: 'pilcrow-transcript-', file: 'transcript.json' },
  stage: { prefix: '.pilcrow-revision-', file: 'session.jsonl' },
};
type Kind = keyof typeof kinds;
const marker = '.pilcrow-owner-v1';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
let scope: string | null | undefined;
function ownerScope(): string | null {
  if (scope !== undefined) return scope;
  scope = null;
  try {
    if (process.platform === 'linux') {
      const boot = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
      const ns = lstatSync('/proc/self/ns/pid');
      // stat the namespace target, not the per-process symlink inode.
      if (!ns.isSymbolicLink() || !uuid.test(boot)) return null;
      const namespace = statSync('/proc/self/ns/pid', { bigint: true });
      scope = 'linux:' + boot + ':' + namespace.dev + ':' + namespace.ino;
    } else if (process.platform === 'darwin') {
      const boot = spawnSync('/usr/sbin/sysctl', ['-n', 'kern.bootsessionuuid'], {
        encoding: 'utf8', timeout: 500, maxBuffer: 1024,
      });
      if (boot.status === 0 && uuid.test(boot.stdout.trim())) scope = 'darwin:' + boot.stdout.trim().toLowerCase();
    }
  } catch { /* No trustworthy local process scope; leave artifacts alone. */ }
  return scope;
}
function same(a: Stats, b: Stats): boolean {
  return a.dev === b.dev && a.ino === b.ino && a.uid === b.uid && a.birthtimeMs === b.birthtimeMs;
}
function privateDir(st: Stats): boolean {
  return st.isDirectory() && st.uid === process.getuid?.() && (st.mode & 0o777) === 0o700;
}
export function makeTranscriptDirectory(root: string, kind: Kind): string {
  const area = kinds[kind];
  const directory = mkdtempSync(join(root, area.prefix));
  try {
    const boot = ownerScope();
    if (boot !== null) {
      const st = lstatSync(directory);
      if (!privateDir(st)) throw new Error('Temporary context directory is not private');
      writeFileSync(join(directory, marker), JSON.stringify({ kind, boot, pid: process.pid,
        uid: st.uid, dev: st.dev, ino: st.ino, birth: st.birthtimeMs }), { flag: 'wx', mode: 0o600 });
    }
    return directory;
  } catch (error) {
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
}
function dead(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 1 || pid > 0x7fffffff) return false;
  try { process.kill(pid, 0); return false; }
  catch (error) { return (error as NodeJS.ErrnoException).code === 'ESRCH'; }
}
function missing(error: unknown): boolean { return (error as NodeJS.ErrnoException)?.code === 'ENOENT'; }
function readOwner(path: string, uid: number) {
  const before = lstatSync(path);
  if (!before.isFile() || before.uid !== uid || before.nlink !== 1 || (before.mode & 0o777) !== 0o600 || before.size > 512) return;
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const st = fstatSync(fd);
    if (!same(before, st) || st.size !== before.size || !st.isFile() || st.nlink !== 1) return;
    const bytes = Buffer.alloc(513);
    const n = readSync(fd, bytes, 0, bytes.length, 0);
    if (n !== st.size) return;
    const owner = JSON.parse(bytes.toString('utf8', 0, n));
    if (!owner || typeof owner !== 'object' || Object.keys(owner).sort().join(',') !== 'birth,boot,dev,ino,kind,pid,uid') return;
    return { owner, st };
  } finally { closeSync(fd); }
}
function reap(root: string, name: string, kind: Kind, boot: string): boolean {
  const directory = join(root, name), markerPath = join(directory, marker);
  const st = lstatSync(directory);
  if (!privateDir(st)) return false;
  const record = readOwner(markerPath, st.uid);
  if (!record) return false;
  const { owner } = record;
  if (owner.kind !== kind || owner.boot !== boot || owner.uid !== st.uid || owner.dev !== st.dev || owner.ino !== st.ino ||
      owner.birth !== st.birthtimeMs || typeof owner.pid !== 'number' || !dead(owner.pid)) return false;
  const file = kinds[kind].file;
  // Only unlink the two known files; an editor's unrelated leftovers are not ours.
  const dir = opendirSync(directory);
  let entry, hasFile = false;
  try {
    while ((entry = dir.readSync()) !== null) {
      if (entry.name !== marker && entry.name !== file) return false;
      if (!entry.isFile()) return false;
      if (entry.name === file) hasFile = true;
    }
  } finally { dir.closeSync(); }
  const current = lstatSync(directory), currentMarker = lstatSync(markerPath);
  if (!privateDir(current) || !same(st, current) || !same(record.st, currentMarker) || currentMarker.nlink !== 1 || !dead(owner.pid)) return false;
  const path = join(directory, file);
  if (hasFile) {
    const data = lstatSync(path);
    if (!data.isFile() || data.nlink !== 1 || data.uid !== st.uid) return false;
    unlinkSync(path);
  }
  unlinkSync(markerPath);
  rmdirSync(directory);
  return true;
}
export function reapAbandonedTranscripts(root: string, kind: Kind, diagnostics: Diagnostics): void {
  const finish = diagnostics.start('context.cleanup');
  let removed = 0, errors = 0;
  try {
    const boot = ownerScope();
    if (boot === null) { finish('denied', 'owner_unverified'); return; }
    const directory = opendirSync(root);
    try {
      let entry;
      while ((entry = directory.readSync()) !== null) {
        if (!entry.isDirectory() || !entry.name.startsWith(kinds[kind].prefix)) continue;
        try { if (reap(root, entry.name, kind, boot)) removed++; }
        catch (error) {
          if (!missing(error) && !(error instanceof SyntaxError)) errors++;
        }
      }
    } finally { directory.closeSync(); }
  } catch (error) { if (!missing(error)) errors++; }
  finish(errors ? 'error' : 'success', errors ? 'runtime_failure' : removed ? 'orphan_removed' : undefined);
}
