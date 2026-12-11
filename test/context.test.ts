import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import type { FileEntry } from '@earendil-works/pi-coding-agent';
import { evalCell, fixture, text, toolCall, type FixtureRun, type WireMessage, type WireRequest } from './fixture-provider.js';

type Content = string | readonly { type: string; text?: string }[] | null | undefined;
type RunEvent = FixtureRun['events'][number];
type MessageEnd = Extract<RunEvent, { type: 'message_end' }>;
type AssistantEnd = MessageEnd & { message: Extract<MessageEnd['message'], { role: 'assistant' }> };
type ToolEnd = Extract<RunEvent, { type: 'tool_execution_end' }>;
type WireToolMessage = Extract<WireMessage, { role: 'tool' }>;
type MessageEntry = Extract<FileEntry, { type: 'message' }>;
type ToolResultEntry = MessageEntry & { message: Extract<MessageEntry['message'], { role: 'toolResult' }> };
type ListedResult = { toolCallId: string; toolName: string; id: string };

const original = 'ORIGINAL_BASH_OUTPUT';
const replacement = 'MODEL_REPLACEMENT';
const bash = (id: string, output: string) => toolCall(id, 'bash', { command: `printf ${output}`, timeout: 5 });
const contentText = (content: Content): string => typeof content === 'string'
  ? content
  : (content ?? []).filter(({ type }) => type === 'text').map(({ text }) => text).join('\n');

function assertFinal(run: FixtureRun, expected: string): void {
  assert.equal(run.signal, null, run.stderr);
  assert.equal(run.code, 0, run.stderr);
  const assistants = run.events.filter((event): event is AssistantEnd =>
    event.type === 'message_end' && event.message.role === 'assistant');
  for (const { message } of assistants) {
    assert.ok(['stop', 'toolUse'].includes(message.stopReason), message.errorMessage ?? message.stopReason);
  }
  const final = assistants.at(-1)?.message;
  assert.equal(final?.stopReason, 'stop', run.stderr);
  assert.equal(contentText(final?.content), expected);
}

function toolOutcome(run: FixtureRun, id: string, isError: boolean) {
  const outcomes = run.events.filter((event): event is ToolEnd =>
    event.type === 'tool_execution_end' && event.toolCallId === id);
  assert.equal(outcomes.length, 1, `executions completed for ${id}`);
  assert.equal(outcomes[0].isError, isError, contentText(outcomes[0].result.content));
  return outcomes[0].result;
}

function toolResult(request: WireRequest, id: string): WireToolMessage {
  const results = request.messages.filter((message): message is WireToolMessage =>
    message.role === 'tool' && message.tool_call_id === id);
  assert.equal(results.length, 1, `provider results for ${id}`);
  return results[0];
}

function rawToolResult(entries: FileEntry[], id: string): ToolResultEntry {
  const entry = entries.find((entry): entry is ToolResultEntry =>
    entry.type === 'message' && entry.message.role === 'toolResult' && entry.message.toolCallId === id);
  assert.ok(entry, `raw session tool result for ${id}`);
  return entry;
}

function conversation(request: WireRequest): WireMessage[] {
  return request.messages.filter((message) => message.role !== 'system' && !(
    message.role === 'user' && contentText(message.content).startsWith('[pihand meter]')
  ));
}

function assertToolPairs(requests: WireRequest[]): void {
  for (const { messages } of requests) {
    let pending: string[] = [];
    for (const message of messages) {
      if (message.role === 'tool') {
        assert.equal(message.tool_call_id, pending.shift(), 'tool result has its matching assistant call');
      } else {
        assert.deepEqual(pending, [], 'each assistant call has a result before the next non-tool message');
        pending = (message.tool_calls ?? []).map(({ id }) => id);
      }
    }
    assert.deepEqual(pending, [], 'request contains the final tool call results');
  }
}

function replaceFromList(toolCallId: string, content: string): string {
  return `
    const results = JSON.parse(await tool.context_memory({ action: 'list' }));
    const target = results.find(result => result.toolCallId === ${JSON.stringify(toolCallId)});
    if (!target) throw new Error('Missing listed tool result');
    print(await tool.context_memory({ action: 'replace', targetId: target.id, content: ${JSON.stringify(content)} }));
  `;
}

function assertUnchangedPrefix(request: WireRequest, prefix: WireMessage[]): void {
  assert.deepEqual(conversation(request).slice(0, prefix.length), prefix);
}

test('PH-06 replaces only the selected Bash result, including after reopening', async (t) => {
  const f = await fixture(t);
  f.script(
    bash('call_old', original),
    evalCell('call_unrelated', 'print("UNCHANGED_EVAL_OUTPUT")'),
    evalCell('call_replace', replaceFromList('call_old', replacement)),
    text('EDIT_FINISHED'),
  );
  const run = await f.run('Read the output and replace only the first result.');
  assertFinal(run, 'EDIT_FINISHED');
  assert.equal(f.requests.length, 4);
  const before = f.requests[2];
  const immediate = f.requests[3];
  assert.equal(contentText(toolOutcome(run, 'call_old', false).content), original);
  assert.match(toolResult(before, 'call_old').content, /ORIGINAL_BASH_OUTPUT/);
  assert.match(toolResult(before, 'call_unrelated').content, /UNCHANGED_EVAL_OUTPUT/);
  assert.equal(toolResult(immediate, 'call_old').content, replacement);
  const expectedPrefix = conversation(before).map((message) => message.role === 'tool' && message.tool_call_id === 'call_old'
    ? { ...message, content: replacement }
    : message);
  assertUnchangedPrefix(immediate, expectedPrefix);
  toolOutcome(run, 'call_replace', false);

  const firstEntries = await f.entries();
  const rawOld = rawToolResult(firstEntries, 'call_old');
  const rawUnrelated = rawToolResult(firstEntries, 'call_unrelated');
  const listed = JSON.parse(contentText(toolOutcome(run, 'call_replace/1', false).content)) as ListedResult[];
  const byCall = new Map(listed.map(({ toolCallId, toolName, id }) => [toolCallId, { id, toolName }]));
  assert.deepEqual(byCall.get('call_old'), { id: rawOld.id, toolName: 'bash' });
  assert.deepEqual(byCall.get('call_unrelated'), { id: rawUnrelated.id, toolName: 'codemode' });
  assert.deepEqual(rawOld.message.content, toolOutcome(run, 'call_old', false).content);
  assert.deepEqual(rawUnrelated.message.content, toolOutcome(run, 'call_unrelated', false).content);

  f.script(evalCell('call_replace_eval', replaceFromList('call_unrelated', 'EVAL_REPLACEMENT')), text('REOPEN_FINISHED'));
  assertFinal(await f.run('Continue the same session.'), 'REOPEN_FINISHED');
  assert.equal(f.requests.length, 6);
  const reopened = f.requests[4];
  assert.equal(toolResult(reopened, 'call_old').content, replacement);
  assertUnchangedPrefix(reopened, conversation(immediate));
  assert.equal(toolResult(f.requests[5], 'call_unrelated').content, 'EVAL_REPLACEMENT');
  assertToolPairs(f.requests);
  assert.deepEqual((await f.entries()).slice(0, firstEntries.length), firstEntries, 'reopen preserves raw history');
});

test('PH-08 rejects invalid edits and rolls back a failed parent without touching sibling history', async (t) => {
  const f = await fixture(t);
  const navigation = join(f.root, 'navigate.mjs');
  await writeFile(navigation, `export default (pi) => {
    pi.registerCommand('fixture-branch', {
      description: 'Navigate to a prior assistant entry without summarizing',
      handler: async (id, ctx) => {
        if ((await ctx.navigateTree(id, { summarize: false })).cancelled) throw new Error('Branch cancelled');
      },
    });
  };`);
  const seedPrompt = 'Create the shared earlier result.';
  f.script(bash('call_old', original), text('SHARED_BRANCH_POINT'));
  assertFinal(await f.run(seedPrompt), 'SHARED_BRANCH_POINT');
  const sharedEntries = await f.entries();
  const sharedLeaf = sharedEntries.find((entry) => entry.type === 'message' && 'content' in entry.message &&
    contentText(entry.message.content) === 'SHARED_BRANCH_POINT');
  const rawUser = sharedEntries.find((entry) => entry.type === 'message' && entry.message.role === 'user' &&
    contentText(entry.message.content) === seedPrompt);
  const rawOld = rawToolResult(sharedEntries, 'call_old');
  assert.ok(sharedLeaf && rawUser, 'shared branch point and actual ineligible user entry');

  f.script(bash('call_sibling', 'SIBLING_BASH_OUTPUT'), text('SIBLING_FINISHED'));
  assertFinal(await f.run('Continue on the sibling branch.'), 'SIBLING_FINISHED');
  const siblingEntries = await f.entries();
  const siblingLeaf = siblingEntries.find((entry) => entry.type === 'message' && 'content' in entry.message &&
    contentText(entry.message.content) === 'SIBLING_FINISHED');
  const siblingResult = rawToolResult(siblingEntries, 'call_sibling');
  assert.ok(siblingLeaf);

  const invalid = (targetId: string) => `await tool.context_memory({ action: 'replace', targetId: '${targetId}', content: 'FORBIDDEN' });`;
  const cases: [id: string, code: string][] = [
    ['call_user_target', invalid(rawUser.id)],
    ['call_sibling_target', invalid(siblingResult.id)],
    ['call_blank_replacement', `await tool.context_memory({ action: 'replace', targetId: '${rawOld.id}', content: '  \\n' });`],
    ['call_blank_checkpoint', `await tool.context_memory({ action: 'checkpoint', content: '  \\n' });`],
    ['call_failed_parent', `${replaceFromList('call_old', 'DISCARDED_AFTER_PARENT_FAILURE')}\nthrow new Error('FIXTURE_SCRIPT_FAILURE');`],
  ];
  const firstAttempt = f.requests.length;
  f.script(...cases.map(([id, code]) => evalCell(id, code)), text('REJECTIONS_FINISHED'));
  const rejected = await f.run([`/fixture-branch ${sharedLeaf.id}`, 'Try invalid edits.'], ['-e', navigation]);
  assertFinal(rejected, 'REJECTIONS_FINISHED');
  assert.equal(f.requests.length, firstAttempt + cases.length + 1);
  const baseline = conversation(f.requests[firstAttempt]);
  const prior = toolResult(f.requests[firstAttempt], 'call_old');
  assert.match(prior.content, /ORIGINAL_BASH_OUTPUT/);
  assert.ok(!baseline.some(({ tool_call_id }) => tool_call_id === 'call_sibling'), 'native branch omitted sibling result');
  for (const [index, [id]] of cases.entries()) {
    const outcome = toolOutcome(rejected, id, true);
    const following = f.requests[firstAttempt + index + 1];
    assert.equal(toolResult(following, 'call_old').content, prior.content, `projection after ${id}`);
    assert.equal(toolResult(following, id).content, contentText(outcome.content));
    assertUnchangedPrefix(following, baseline);
  }
  toolOutcome(rejected, 'call_failed_parent/2', false); // The edit was staged before the script failed.
  assert.match(contentText(toolOutcome(rejected, 'call_failed_parent', true).content), /FIXTURE_SCRIPT_FAILURE/);
  for (const [id] of cases.slice(0, -1)) toolOutcome(rejected, `${id}/1`, true);

  const rejectedEntries = await f.entries();
  assert.deepEqual(rejectedEntries.slice(0, siblingEntries.length), siblingEntries, 'raw shared and sibling entries are unchanged');
  assert.deepEqual(rejectedEntries.filter(({ type }) => type === 'context_edit' || type === 'compaction'), [], 'no rejected operation persisted an edit');
  for (const [id] of cases) assert.equal(rawToolResult(rejectedEntries, id).message.isError, true);

  // A real committed edit on this branch must still be invisible when revisiting its sibling.
  f.script(evalCell('call_valid', replaceFromList('call_old', replacement)), text('EDITED_ACTIVE_BRANCH'));
  assertFinal(await f.run('Edit the common result on this branch only.'), 'EDITED_ACTIVE_BRANCH');
  const editedRequest = f.requests.at(-1);
  assert.ok(editedRequest);
  assert.equal(toolResult(editedRequest, 'call_old').content, replacement);
  f.script(text('SIBLING_REOPENED'));
  assertFinal(await f.run([`/fixture-branch ${siblingLeaf.id}`, 'Revisit the sibling.'], ['-e', navigation]), 'SIBLING_REOPENED');
  const siblingRequest = f.requests.at(-1);
  assert.ok(siblingRequest);
  assert.deepEqual(toolResult(siblingRequest, 'call_old'), prior);
  assert.match(toolResult(siblingRequest, 'call_sibling').content, /SIBLING_BASH_OUTPUT/);
  assert.ok(!siblingRequest.messages.some(({ tool_call_id }) => tool_call_id === 'call_valid'));
  assertToolPairs(f.requests);
  assert.deepEqual((await f.entries()).slice(0, rejectedEntries.length), rejectedEntries, 'committing only appends to raw history');
});
