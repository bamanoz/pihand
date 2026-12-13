import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fixture, text } from './fixture-provider.js';

const projectMarker = 'PILCROW_PROJECT_CONTEXT_MARKER';
const profileMarker = 'PILCROW_PROFILE_CONTEXT_MARKER';

test('PH-04 forwards Pi-discovered context by default and honors --no-context-files', async (t) => {
  const f = await fixture(t);
  await Promise.all([
    writeFile(join(f.cwd, 'AGENTS.md'), projectMarker + '\n'),
    writeFile(join(f.agentDir, 'AGENTS.md'), profileMarker + '\n'),
  ]);

  for (const useContext of [true, false]) {
    f.script(text('PROVIDER_OK'));
    const result = await f.run('Check the project context.', useContext ? [] : ['--no-context-files']);
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /PROVIDER_OK/);
    const request = f.requests.at(-1);
    assert.ok(request);
    assert.deepEqual(request.tools?.map(tool => tool.function.name), ['bash', 'codemode']);
    const system = request.messages.filter(msg => msg.role === 'system' || msg.role === 'developer');
    const wire = JSON.stringify(system);
    assert.match(wire, /You are Pilcrow/);
    assert.doesNotMatch(wire, /You are a coding assistant running inside pi/);
    for (const marker of [projectMarker, profileMarker]) {
      assert.equal(wire.split(marker).length - 1, useContext ? 1 : 0, marker);
    }
    if (useContext) assert.ok(wire.indexOf(profileMarker) < wire.indexOf(projectMarker));
  }
  assert.equal(f.requests.length, 2);
});
