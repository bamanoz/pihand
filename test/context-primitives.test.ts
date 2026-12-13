import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test, { type TestContext } from 'node:test';
import { SessionManager, convertToLlm } from '@earendil-works/pi-coding-agent';
import { InvalidTranscript, materializeTranscript, TranscriptSnapshot } from '../src/transcript/snapshot.js';
import { TranscriptSession } from '../src/transcript/session.js';

const model = { api: 'openai-completions', provider: 'fixture', model: 'fixture' } as const;
const usage = { input: 32, output: 4, totalTokens: 36, cacheRead: 0, cacheWrite: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
const user = (content: string) => ({ role: 'user' as const, content, timestamp: Date.now() });
const text = (value: string) => ({ type: 'text' as const, text: value });
const assistant = (...calls: string[]) => ({ ...model, role: 'assistant' as const, usage, timestamp: Date.now(),
  stopReason: 'toolUse' as const, content: calls.map(id => ({ type: 'toolCall' as const, id, name: 'bash', arguments: { command: 'false' } })) });
const result = (id: string, value: string) => ({ role: 'toolResult' as const, toolName: 'bash', toolCallId: id,
  isError: false, content: [text(value)], timestamp: Date.now() });
const workingDir = async (t: TestContext) => {
  const directory = await mkdtemp(join(process.env.PILCROW_TEST_TMPDIR ?? tmpdir(), 'ph25-primitive-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
};

test('working JSON accepts ordered replacements and opaque references but denies forged history', async t => {
  const directory = await workingDir(t);
  const snapshot = new TranscriptSnapshot([
    { role: 'system', content: 'SYSTEM_NEVER_IN_JSON', timestamp: 0 }, user('old'),
    { ...assistant('a', 'b'), content: [{ type: 'thinking', thinking: 'PRIVATE', thinkingSignature: 'PROVIDER_SIGNATURE' }, ...assistant('a', 'b').content] },
    result('a', 'first'), result('b', 'second'), user('latest'),
  ], model);
  const original = JSON.parse(snapshot.bytes.toString());
  assert.doesNotMatch(snapshot.bytes.toString(), /SYSTEM_NEVER_IN_JSON|PROVIDER_SIGNATURE|PRIVATE/);
  assert.equal(snapshot.read(snapshot.bytes), undefined);
  const file = await materializeTranscript(snapshot, directory);
  assert.deepEqual(await readdir(directory), [file.path.split('/').at(-2)]);
  try {
    const edited = { ...original, messages: [original.messages[4], ...original.messages.slice(1, 4),
      { role: 'user', content: [text('inserted summary')] }] };
    await writeFile(file.path, JSON.stringify(edited));
    const revision = await file.read(); assert.ok(revision);
    assert.deepEqual(revision.prefix.map(m => m.role), ['user', 'assistant', 'toolResult', 'toolResult', 'user']);
    assert.equal(revision.prefix[1].role === 'assistant' && revision.prefix[1].content[0].type === 'thinking' &&
      revision.prefix[1].content[0].thinkingSignature, 'PROVIDER_SIGNATURE');
    for (const bad of [{ ...original, revision: 'stale' }, { ...original, messages: [original.messages[1], original.messages[3]] },
      { ...original, messages: [{ role: 'system', content: [text('bad')] }] },
      { ...original, messages: [{ role: 'assistant', content: [{ type: 'ref', id: '2:0' }] }] },
      { ...original, messages: [{ role: 'user', content: [{ type: 'image', data: '====', mimeType: 'image/png' }] }] }]) {
      await writeFile(file.path, JSON.stringify(bad)); await assert.rejects(() => file.read(), InvalidTranscript);
    }
    const other = join(directory, 'protected.json'); await writeFile(other, snapshot.bytes);
    await rm(file.path); await symlink(other, file.path); await assert.rejects(() => file.read(), InvalidTranscript);
    assert.deepEqual(await readFile(other), snapshot.bytes);
  } finally { await file.close(); }
  await assert.rejects(() => access(file.path), { code: 'ENOENT' });
});

test('native revision isolation keeps the original branch until publication and never doubles usage', async t => {
  const directory = await workingDir(t), sessionDir = join(directory, 'sessions'); await mkdir(sessionDir);
  const original = SessionManager.create(directory, sessionDir);
  original.appendModelChange(model.provider, model.model);
  original.appendMessage({ role: 'system', content: 'HOST_SYSTEM', timestamp: 0 });
  original.appendMessage(user('original'));
  const anchor = original.appendMessage(user('reorder me'));
  original.appendMessage(assistant('a', 'b')); original.appendMessage(result('a', 'result one'));
  const oldLeaf = original.appendMessage(result('b', 'result two'));
  const path = original.getSessionFile()!; const old = await readFile(path, 'utf8');
  const tx = new TranscriptSession(original);
  const revised = { prefix: [user('reordered'), user('changed original')] };
  tx.begin(anchor, revised);
  const trial = () => convertToLlm(tx.manager.buildSessionProjection().messages);
  assert.equal(tx.manager.getSessionFile(), path);
  assert.deepEqual(trial().map(m => m.role), ['system', 'user', 'user', 'assistant', 'toolResult', 'toolResult']);
  assert.deepEqual(trial().filter(m => m.role === 'toolResult').map(m => m.toolCallId), ['a', 'b']);
  assert.equal(trial().find(m => m.role === 'assistant')?.usage.totalTokens, 0);
  assert.equal(await readFile(path, 'utf8'), old);
  assert.equal(SessionManager.open(path).getLeafId(), oldLeaf);
  tx.manager.appendMessage({ ...assistant(), content: [text('indecisive trial only')], stopReason: 'error' });
  tx.manager.appendMessage(user('steering during the failed trial')); tx.rollback();
  assert.doesNotMatch(await readFile(path, 'utf8'), /indecisive trial only/);
  assert.ok(trial().some(m => m.role === 'user' && m.content === 'steering during the failed trial'));
  tx.begin(anchor, revised); tx.manager.appendMessage(user('new steering')); tx.accept();
  const reopened = SessionManager.open(path); const contents = await readFile(path, 'utf8');
  assert.ok(contents.startsWith(old)); assert.doesNotMatch(contents, /indecisive trial only/);
  assert.deepEqual(convertToLlm(reopened.buildSessionProjection().messages).filter(m => m.role === 'user').map(m => m.content),
    ['reordered', 'changed original', 'steering during the failed trial', 'new steering']);
  const accounted = reopened.getEntries().reduce((sum, e) => sum + (e.type === 'message' && e.message.role === 'assistant' ? e.message.usage.totalTokens : 0), 0);
  assert.equal(accounted, usage.totalTokens);
  reopened.branch(oldLeaf); assert.ok(convertToLlm(reopened.buildSessionProjection().messages).some(m => m.role === 'user' && m.content === 'original'));
  assert.deepEqual(await readdir(sessionDir), [path.split('/').at(-1)]);
});

test('native revision rejects a detected competing append before publication', async t => {
  const directory = await workingDir(t); const original = SessionManager.create(directory, directory);
  const anchor = original.appendMessage(user('original')); const path = original.getSessionFile()!;
  const tx = new TranscriptSession(original); tx.begin(anchor, { prefix: [user('candidate')] });
  SessionManager.open(path).appendMessage(user('competing append'));
  assert.throws(() => tx.accept(), InvalidTranscript); tx.rollback();
  assert.match(await readFile(path, 'utf8'), /competing append/); assert.doesNotMatch(await readFile(path, 'utf8'), /candidate/);
  assert.throws(() => tx.begin(anchor, { prefix: [user('candidate')] }), InvalidTranscript);
  assert.deepEqual(await readdir(directory), [path.split('/').at(-1)]);
});
