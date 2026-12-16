import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { fixture, text, toolCall } from './fixture-provider.js';

const supported = ['darwin', 'linux'].includes(process.platform);
const cleanPlatform = { skip: !supported && 'requires verifiable process scope' };
const cli = process.env.PILCROW_BIN ?? fileURLToPath(new URL('../bin/pilcrow.js', import.meta.url));
const ownerModule = new URL('../src/transcript/ownership.js', import.meta.url).href;
const probe = async (path: string) => {
  for (let i = 0; i < 160; i++) {
    const value = await readFile(path, 'utf8').catch(() => undefined);
    if (value) return value;
    await delay(25);
  }
  throw new Error('Expected fixture marker');
};

test('PH-25 reaps a killed edit without touching a live session or native history', cleanPlatform, async t => {
  const killed = await fixture(t), live = await fixture(t);
  const temp = join(killed.root, 'tmp');
  const run = (f: typeof killed, prompt: string, diagnostics = false) => {
    const child = spawn('bun', [cli, ...f.modelArgs, '--session-dir', f.sessionDir, '--session', f.session, '-p', '--', prompt], {
      cwd: f.cwd, env: { ...f.env, TMPDIR: temp, TMP: temp, TEMP: temp, no_proxy: 'localhost,127.0.0.1',
        PILCROW_DIAGNOSTICS: diagnostics ? '1' : '0' }, stdio: ['ignore', 'pipe', 'pipe'], timeout: 10000, killSignal: 'SIGKILL',
    });
    const closed = once(child, 'close');
    t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await closed; });
    let out = '', err = '';
    child.stdout.on('data', chunk => { out += chunk; }); child.stderr.on('data', chunk => { err += chunk; });
    return { child, closed, result: () => ({ out, err }) };
  };
  killed.script(text('BASELINE_REPLY'));
  assert.deepEqual(await run(killed, 'ORIGINAL_PREFIX').closed, [0, null]);
  const before = await readFile(killed.session, 'utf8');
  async function begin(f: typeof killed) {
    const marker = join(f.root, 'opened');
    const proceed = join(f.root, 'continue');
    const code = 'const fs=await import("node:fs/promises"); const p=await context_path(); const x=JSON.parse(await fs.readFile(p,"utf8")); '
      + 'x.messages=[{role:"user",content:[{type:"text",text:"UNACCEPTED_DRAFT"}]}]; await fs.writeFile(p,JSON.stringify(x)); '
      + 'await fs.writeFile('+JSON.stringify(marker)+',p); for(let i=0;i<350;i++){if(await fs.access('+JSON.stringify(proceed)
      + ').then(()=>true,()=>false))break; await new Promise(resolve=>setTimeout(resolve,25));}';
    f.script(toolCall('probe-edit', 'codemode', { language: 'js', code }));
    const job = run(f,'INTERRUPTED_PROMPT');
    return { ...job, path: await probe(marker), proceed };
  }
  const a = await begin(killed), b = await begin(live);
  assert.ok(a.child.kill('SIGKILL'));
  assert.deepEqual(await a.closed, [null,'SIGKILL']);
  assert.match(await readFile(a.path,'utf8'), /UNACCEPTED_DRAFT/);
  assert.match(basename(join(a.path, '..')), /^pilcrow-transcript-/);
  const unrelated = join(temp,'pilcrow-transcript-unmarked');
  await mkdir(unrelated,{mode:0o700});
  await writeFile(join(unrelated,'transcript.json'),'unrelated');
  await symlink(unrelated,join(temp,'pilcrow-transcript-link'));
  killed.script(text('REOPENED_REPLY'));
  const reopened = run(killed,'REOPENED_PROMPT',true);
  assert.deepEqual(await reopened.closed,[0,null]);
  assert.equal(reopened.result().out,'REOPENED_REPLY\n');
  await assert.rejects(access(a.path),{code:'ENOENT'});
  assert.match(await readFile(b.path,'utf8'),/UNACCEPTED_DRAFT/);
  assert.equal(await readFile(join(temp,'pilcrow-transcript-link','transcript.json'),'utf8'),'unrelated');
  const after = await readFile(killed.session,'utf8');
  assert.ok(after.startsWith(before));
  assert.doesNotMatch(after,/"text":"UNACCEPTED_DRAFT"/);
  const stderr = reopened.result().err;
  assert.doesNotMatch(stderr,/UNACCEPTED_DRAFT|ORIGINAL_PREFIX|pilcrow-transcript-/);
  const records = stderr.split('\n').filter(line => line.includes('"operation":"context.cleanup"')).map(line=>JSON.parse(line));
  const span = records.find(r=>r.signal==='span'&&r.reason==='orphan_removed');
  assert.ok(span && span.outcome==='success' && span.duration_ms>=0);
  assert.deepEqual(records.filter(r=>r.operation_id===span.operation_id).map(r=>r.signal),['span','metric','metric','log']);
  live.script(text('LIVE_EDIT_ACCEPTED'));
  await writeFile(b.proceed,'go');
  assert.deepEqual(await b.closed,[0,null]);
  assert.equal(b.result().out,'LIVE_EDIT_ACCEPTED\n');
  assert.doesNotMatch(b.result().err,/context\.cleanup/);
  await assert.rejects(access(b.path),{code:'ENOENT'});
});

test('PH-25 reaps only verified publication staging files', cleanPlatform, async t => {
  const f = await fixture(t);
  f.script(text('STAGING_BASELINE'));
  assert.equal((await f.run('ORIGINAL')).code,0);
  const before = await readFile(f.session,'utf8');
  const producer = spawn(process.execPath,['--input-type=module','-e',String.raw`
    import { lstatSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
    import { basename, join } from 'node:path';
    const {makeTranscriptDirectory} = await import(process.argv[1]);
    const root = process.argv[2];
    const make = () => makeTranscriptDirectory(root,'stage');
    const [normal, linked, unrelated, wrongOwner, reused, oldStage] = Array.from({length:6},make);
    for (const dir of [normal, unrelated, wrongOwner, reused, oldStage]) writeFileSync(join(dir,'session.jsonl'),'stage');
    symlinkSync(process.argv[3],join(linked,'session.jsonl'));
    writeFileSync(join(unrelated,'unrelated'),'keep');
    const marker = '.pilcrow-owner-v1';
    function change(dir, change) {
      const p=join(dir,marker), record=JSON.parse(readFileSync(p,'utf8'));
      Object.assign(record,change); writeFileSync(p,JSON.stringify(record));
    }
    change(wrongOwner,{ino:lstatSync(wrongOwner).ino+1});
    change(reused,{pid:process.ppid});
    const oldBrand = ['pi', 'hand'].join('');
    const former = oldStage.replace(/\.pilcrow-revision-([^/]+)$/, '.' + oldBrand + '-revision-$1');
    if (former === oldStage) throw new Error('Expected the new staging prefix');
    renameSync(join(oldStage,marker),join(oldStage,'.' + oldBrand + '-owner-v1'));
    renameSync(oldStage,former);
    console.log(JSON.stringify({normal,linked,unrelated,wrongOwner,reused,former}));
  `,ownerModule,f.sessionDir,f.session],{cwd:f.cwd,env:f.env,stdio:['ignore','pipe','pipe'],timeout:5000,killSignal:'SIGKILL'});
  let out = '', err = '';
  producer.stdout.on('data',chunk=>{ out += chunk; }); producer.stderr.on('data',chunk=>{ err += chunk; });
  assert.deepEqual(await once(producer,'close'),[0,null],err);
  const dirs = JSON.parse(out);
  f.script(text('STAGING_REOPENED'));
  assert.equal((await f.run('FOLLOWUP')).code,0);
  await assert.rejects(access(dirs.normal),{code:'ENOENT'});
  assert.ok((await readFile(f.session,'utf8')).startsWith(before));
  assert.ok((await readFile(join(dirs.linked,'session.jsonl'),'utf8')).startsWith(before));
  assert.equal(await readFile(join(dirs.unrelated,'unrelated'),'utf8'),'keep');
  for (const keep of [dirs.wrongOwner,dirs.reused]) await access(join(keep,'session.jsonl'));
  assert.equal(await readFile(join(dirs.former,'session.jsonl'),'utf8'),'stage');
});
