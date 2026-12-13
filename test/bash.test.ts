import assert from 'node:assert/strict';
import test from 'node:test';
import { evalCell, fixture, text, toolCall, type FixtureRun } from './fixture-provider.js';

const bash = (id: string, command: string, timeout?: number) => toolCall(id, 'bash', { command, timeout });

function bashOutcome(run: FixtureRun, id: string, isError = false): string {
  const outcomes = run.events.flatMap(event => event.type === 'tool_execution_end' && event.toolCallId === id ? [event] : []);
  assert.equal(outcomes.length, 1, `executions completed for ${id}`);
  const { result } = outcomes[0];
  const output = result.content.flatMap(item => item.type === 'text' ? [item.text] : []).join('\n');
  assert.equal(outcomes[0].isError, isError, output);
  return output;
}

test('PH-17 retains shell changes to inherited environment across Bash and sh()', async (t) => {
  const f = await fixture(t, { env: { PILCROW_TEST_INHERITED: 'initial' } });
  const nestedCommand = 'printf "%s | %s | %s" "$PILCROW_TEST_INHERITED" "${PATH%%:*}" "$PI_MODEL"; unset PILCROW_TEST_INHERITED';
  f.script(
    bash('call_set', 'printf "%s" "$PILCROW_TEST_INHERITED"; export PILCROW_TEST_INHERITED=changed; export PATH="/pilcrow-probe:$PATH"'),
    evalCell('call_nested', `print(await sh(${JSON.stringify(nestedCommand)}));`),
    bash('call_check', 'printf "%s" "${PILCROW_TEST_INHERITED-unset}"'),
    text('DONE'),
  );
  const run = await f.run('Verify inherited shell state.');
  assert.equal(run.code, 0, run.stderr);
  assert.equal(run.signal, null);
  assert.equal(bashOutcome(run, 'call_set'), 'initial');
  assert.equal(bashOutcome(run, 'call_nested').trim(), 'changed | /pilcrow-probe | probe');
  assert.equal(bashOutcome(run, 'call_check'), 'unset');
});

test('Bash rejects invalid deadlines without running the command and resets on a real timeout', async (t) => {
  const f = await fixture(t);
  const sideEffect = 'pilcrow_bad_timeout=executed; printf EXECUTED';
  f.script(
    bash('call_seed', 'pilcrow_state=retained; printf SEEDED'),
    bash('call_zero', sideEffect, 0),
    bash('call_negative', sideEffect, -1),
    bash('call_overflow', sideEffect, 2_147_483),
    bash('call_at_limit', 'printf ACCEPTED', 2_147_482.647),
    bash('call_unchanged', 'printf "%s | %s" "${pilcrow_bad_timeout-unset}" "$pilcrow_state"'),
    bash('call_timeout', 'sleep 2; printf FINISHED', 0.1),
    bash('call_reset', 'printf "%s" "${pilcrow_state-unset}"'),
    text('DONE'),
  );
  const run = await f.run('Verify Bash timeout handling.');
  assert.equal(run.code, 0, run.stderr);
  assert.equal(run.signal, null);
  for (const id of ['call_zero', 'call_negative', 'call_overflow']) {
    assert.match(bashOutcome(run, id, true), /Invalid timeout/);
  }
  assert.doesNotMatch(run.stderr, /TimeoutOverflowWarning/);
  assert.equal(bashOutcome(run, 'call_at_limit'), 'ACCEPTED');
  assert.equal(bashOutcome(run, 'call_unchanged'), 'unset | retained');
  assert.match(bashOutcome(run, 'call_timeout', true), /timed out after 0\.1 seconds/);
  assert.equal(bashOutcome(run, 'call_reset'), 'unset');
});
