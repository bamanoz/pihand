import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { fixture, providerError, text, toolCall } from './fixture-provider.js';

const pc = process.env.PILCROW_BIN ?? fileURLToPath(new URL('../bin/pilcrow.js', import.meta.url));
const stock = fileURLToPath(new URL('../../node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js', import.meta.url));
type Fixture = Awaited<ReturnType<typeof fixture>>;
const plugin = [
  'const mark = phase => process.stdout.write("OUTPUT_PROBE_" + phase + "\\n");',
  'mark("IMPORT");',
  'export default pi => {',
  '  pi.on("session_start", () => { mark("START"); console.log("OUTPUT_PROBE_CONSOLE"); });',
  '  pi.on("turn_start", () => { mark("TURN"); });',
  '  pi.on("session_shutdown", () => { mark("SHUTDOWN"); });',
  '};',
].join('\n');
const rewrite = 'const fs=await import("node:fs/promises"), p=process.env.PILCROW_CONTEXT_FILE; const x=JSON.parse(await fs.readFile(p,"utf8")); x.messages=[{role:"user",content:[{type:"text",text:"EDITED_OUTPUT_PROBE"}]}]; await fs.writeFile(p,JSON.stringify(x));';
const bashEdit = toolCall('rewrite-output', 'bash', {command: 'node --input-type=module -e '+JSON.stringify(rewrite)});
const launches = [stock, pc] as const;

async function installPlugin(f: Fixture): Promise<string[]> {
  const path = join(f.root, 'noisy.mjs');
  await writeFile(path, plugin);
  return [...f.modelArgs, '--session-dir', f.sessionDir, '--session', f.session, '--extension', path];
}
function start(f: Fixture, bin: string, args: string[], rpc = false) {
  return spawn(bin === stock ? process.execPath : 'bun', [bin, ...args], {cwd:f.cwd, env:{...f.env,no_proxy:'localhost,127.0.0.1'},
    stdio:[rpc ? 'pipe' : 'ignore','pipe','pipe'], timeout:12000, killSignal:'SIGKILL'});
}
async function print(f: Fixture, bin: string, args: string[]) {
  const child = start(f, bin, args);
  let out = '', err = '';
  child.stdout!.setEncoding('utf8').on('data', chunk => { out += chunk; });
  child.stderr!.setEncoding('utf8').on('data', chunk => { err += chunk; });
  const [code, signal] = await once(child, 'close');
  assert.equal(signal, null, err);
  return {out, err, code};
}
function checkStreams(out: string, err: string) {
  const marks = [...err.matchAll(/OUTPUT_PROBE_([A-Z]+)/g)].map(m => m[1]);
  for (const phase of ['IMPORT','START','CONSOLE','TURN','SHUTDOWN']) assert.ok(marks.includes(phase), phase + ': ' + err);
  assert.doesNotMatch(out, /(?:^|\n)OUTPUT_PROBE_/);
}
function checkEdit(f: Fixture) {
  const users = f.requests.at(-1)?.messages.filter(m => m.role === 'user');
  assert.match(JSON.stringify(users), /EDITED_OUTPUT_PROBE/);
}

test('PH-26 keeps print and JSON output clean while extensions write', async t => {
  for (const bin of launches) for (const mode of ['text', 'json'] as const) {
    const f = await fixture(t);
    if (bin === pc) f.script(bashEdit);
    else f.script(toolCall('rewrite-output', 'bash', {command:'printf no-edit'}));
    f.script(text('CLEAN_ANSWER'));
    const r = await print(f, bin, [...await installPlugin(f), ...(mode === 'json' ? ['--mode','json'] : ['--print']), '--','ORIGINAL']);
    assert.equal(r.code,0,r.err);
    checkStreams(r.out,r.err);
    if (mode === 'text') assert.equal(r.out, 'CLEAN_ANSWER\n');
    else {
      const events = r.out.trimEnd().split('\n').map(line=>JSON.parse(line));
      assert.equal(events[0].type, 'session');
      const pos = (type: string) => events.findIndex(e=>e.type === type);
      assert.ok(pos('tool_execution_start') > 0 && pos('tool_execution_end') > pos('tool_execution_start'));
      assert.ok(pos('agent_end') > pos('tool_execution_end'));
      const stream = events.filter(e=>e.type==='message_update');
      assert.ok(stream.length > 0);
      const tool = stream.find(e=>e.assistantMessageEvent?.type==='toolcall_start');
      assert.deepEqual([tool?.assistantMessageEvent.id,tool?.assistantMessageEvent.toolName], ['rewrite-output','bash']);
      assert.ok(stream.every(e=>!('message' in e) && !('partial' in e.assistantMessageEvent)));
      assert.equal(events.at(-1).type, 'agent_settled');
      assert.match(JSON.stringify(events[pos('agent_end')]), /CLEAN_ANSWER/);
    }
    if (bin === pc) checkEdit(f);
  }
});

test('PH-26 keeps RPC startup and replacement output clean while extensions write', async t => {
  for (const bin of launches) {
    const f = await fixture(t);
    const child = start(f, bin, [...await installPlugin(f), '--mode', 'rpc'], true);
    const closed = once(child, 'close');
    t.after(async () => { if (child.exitCode === null) child.kill('SIGKILL'); await closed; });
    let out = '', err = '';
    child.stdout!.setEncoding('utf8').on('data', chunk => { out += chunk; });
    child.stderr!.setEncoding('utf8').on('data', chunk => { err += chunk; });
    const lines = createInterface({input:child.stdout!});
    const read = lines[Symbol.asyncIterator]();
    async function until(type: string, id?: string) {
      for (;;) {
        const next = await read.next();
        assert.ok(!next.done,'RPC closed: '+err);
        const event = JSON.parse(next.value);
        if (event.type === type && (!id || id === event.id)) return event;
      }
    }
    async function command(type: string, fields: Record<string,unknown> = {}) {
      const id = 'probe-'+type;
      child.stdin!.write(JSON.stringify({id,type,...fields})+'\n');
      const reply = await until('response',id);
      assert.equal(reply.success,true, JSON.stringify(reply));
    }
    await command('get_state');
    await command('new_session');
    if (bin === pc) f.script(bashEdit);
    f.script(text('RPC_CLEAN_ANSWER'));
    await command('prompt',{message:'ORIGINAL'});
    await until('agent_end');
    child.stdin!.end();
    const [code, signal] = await closed;
    assert.equal(signal,null,err); assert.equal(code,0,err);
    checkStreams(out,err);
    assert.match(out,/RPC_CLEAN_ANSWER/);
    if (bin === pc) checkEdit(f);
  }
});

test('PH-26 reports a failed print request on stderr and exits nonzero', async t => {
  for (const bin of launches) {
    const f = await fixture(t);
    f.script(providerError('invalid_parameter','OUTPUT_FIXTURE_PROVIDER_FAILURE'));
    const r = await print(f,bin,[...await installPlugin(f),'--print','--','ORIGINAL']);
    assert.equal(r.code,1,r.err);
    assert.equal(r.out,'');
    assert.match(r.err,/OUTPUT_FIXTURE_PROVIDER_FAILURE/);
    checkStreams(r.out,r.err);
  }
});
