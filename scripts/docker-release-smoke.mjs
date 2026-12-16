import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const profile = '/home/bun/.pi/agent';
const workdir = '/test-workspace';
const question = 'PILCROW_CONTAINER_FIRST_PROMPT';
const followUp = 'PILCROW_CONTAINER_RESUME_PROMPT';
const firstReply = 'PILCROW_CONTAINER_FIRST_REPLY';
const nextReply = 'PILCROW_CONTAINER_RESUMED_REPLY';
const digest = value => /^sha256:[0-9a-f]{64}$/.test(value ?? '');

// Executed inside each disposable container. The provider has no listening address
// outside that container, and Docker gives it no external network interface.
async function fixture(phase, version) {
  assert.ok(process.getuid() > 0);
  assert.equal(homedir(), '/home/bun');
  assert.equal(process.cwd(), workdir);
  const { readFile } = await import('node:fs/promises');
  const { createServer } = await import('node:http');
  assert.equal(await readFile('marker.txt', 'utf8'), 'workspace-only\n');
  let requests = 0;
  let validRequest = false;
  const server = createServer(async (req, res) => {
    try {
      assert.equal(req.method, 'POST');
      assert.equal(req.url, '/v1/chat/completions');
      let input = '';
      for await (const chunk of req) input += chunk;
      const body = JSON.parse(input);
      assert.equal(body.model, 'probe');
      const messages = body.messages.filter(message => ['user', 'assistant'].includes(message.role) &&
        [question, followUp, firstReply].some(marker => JSON.stringify(message.content ?? '').includes(marker)));
      const observed = messages.map(message => [message.role, JSON.stringify(message.content)]);
      const expected = phase === 'seed' ? [['user', question]] :
        [['user', question], ['assistant', firstReply], ['user', followUp]];
      assert.equal(observed.length, expected.length);
      for (const [i, [role, content]] of expected.entries()) {
        assert.equal(observed[i][0], role);
        assert.ok(observed[i][1].includes(content));
      }
      assert.equal(++requests, 1);
      const chunk = { id: 'chatcmpl-container', object: 'chat.completion.chunk', created: 1, model: 'probe' };
      const choice = (delta, finish_reason) => ({ choices: [{ index: 0, delta, finish_reason }] });
      const records = [choice({ role: 'assistant', content: phase === 'seed' ? firstReply : nextReply }, null),
        choice({}, 'stop'), { choices: [], usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } }];
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end(records.map(record => 'data: ' + JSON.stringify({ ...chunk, ...record }) + '\n\n').join('') + 'data: [DONE]\n\n');
      validRequest = true;
    } catch {
      res.writeHead(422);
      res.end();
    }
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(17832, '127.0.0.1', ok));
  try {
    if (phase === 'seed') {
      assert.deepEqual(await readdir(profile), []);
      await writeFile(join(profile, 'settings.json'), JSON.stringify({ defaultProvider: 'fixture', defaultModel: 'probe', retry: { enabled: false } }), { flag: 'wx' });
      await writeFile(join(profile, 'models.json'), JSON.stringify({ providers: { fixture: {
        baseUrl: 'http://127.0.0.1:17832/v1', api: 'openai-completions', apiKey: 'fixture-only',
        models: [{ id: 'probe', contextWindow: 128000, maxTokens: 4096 }],
      } } }), { flag: 'wx' });
    }
    const launch = async args => {
      const child = Bun.spawn(['pc', ...args], { stdout: 'pipe', stderr: 'ignore' });
      const timeout = setTimeout(() => child.kill('SIGKILL'), 15000);
      try {
        const [code, output] = await Promise.all([child.exited, new Response(child.stdout).text()]);
        assert.equal(code, 0);
        return output.trim();
      } finally { clearTimeout(timeout); }
    };
    assert.equal(await launch(['--version']), version);
    const output = await launch(['--provider', 'fixture', '--model', 'probe', '--no-approve', '-p', ...(phase === 'resume' ? ['--continue'] : []), '--', phase === 'seed' ? question : followUp]);
    assert.equal(output, phase === 'seed' ? firstReply : nextReply);
    assert.equal(requests, 1);
    assert.ok(validRequest);
    const sessions = (await readdir(join(profile, 'sessions'), { recursive: true })).filter(file => file.endsWith('.jsonl'));
    assert.equal(sessions.length, 1);
    const transcript = await readFile(join(profile, 'sessions', sessions[0]), 'utf8');
    assert.ok(transcript.includes(firstReply) && (phase === 'seed' || transcript.includes(nextReply)));
  } finally { server.closeAllConnections(); server.close(); }
}

async function run(args) {
  const [context, platform, image, scratch, version] = args;
  assert.ok(args.length === 5 && context && ['linux/arm64', 'linux/amd64'].includes(platform) && digest(image) && scratch && ['0.5.0', '0.7.0'].includes(version), 'usage: node scripts/docker-release-smoke.mjs CONTEXT PLATFORM IMAGE_CONFIG_DIGEST SCRATCH_ROOT VERSION (0.5.0 or 0.7.0)');
  const runId = randomUUID();
  const started = performance.now();
  const tag = 'pc-release-smoke-' + runId;
  const report = (stage, outcome, reason) => console.log(JSON.stringify({ runId, stage, outcome, platform, image,
    elapsedMs: Math.round(performance.now() - started), ...(reason ? { reason } : {}) }));
  const docker = (...argv) => spawnSync('docker', ['--context', context, ...argv], { encoding: 'utf8', timeout: 30000 });
  let stage = 'native-engine-check';
  const invoke = (...argv) => {
    const result = docker(...argv);
    if (result.status !== 0) throw new Error('docker-command-failed');
    return result.stdout.trim();
  };
  let ownedVolume = false;
  const containers = new Set();
  let workspace;
  try {
    const engine = JSON.parse(invoke('info', '--format', '{{json .}}'));
    const canonical = { aarch64: 'arm64', arm64: 'arm64', x86_64: 'amd64', amd64: 'amd64' };
    const enginePlatform = engine.OSType + '/' + canonical[engine.Architecture];
    if (platform !== enginePlatform) throw new Error('native-engine-platform-mismatch');
    report(stage, 'passed');
    stage = 'image-config';
    const [info] = JSON.parse(invoke('image', 'inspect', image));
    assert.equal(info.Id, image);
    assert.equal(info.Os + '/' + info.Architecture, platform);
    assert.equal(info.Config.User, 'bun');
    assert.equal(info.Config.WorkingDir, '/workspace');
    assert.deepEqual(info.Config.Cmd, ['pc']);
    assert.equal(info.Config.Labels['org.opencontainers.image.version'], version);
    report(stage, 'passed');
    stage = 'profile-setup';
    workspace = await mkdtemp(join(resolve(scratch), tag + '-'));
    await chmod(workspace, 0o755);
    await writeFile(join(workspace, 'marker.txt'), 'workspace-only\n');
    invoke('volume', 'create', '--label', 'pilcrow.release-smoke=' + runId, tag);
    ownedVolume = true;
    const common = ['--pull', 'never', '--platform', platform, '--network', 'none',
      '--mount', 'type=volume,source=' + tag + ',target=' + profile,
      '--mount', 'type=bind,source=' + workspace + ',target=' + workdir + ',readonly',
      '--workdir', workdir, '-e', 'PI_OFFLINE=1'];
    for (const phase of ['seed', 'resume']) {
      stage = phase === 'seed' ? 'workspace-and-provider' : 'replacement-resume';
      const name = tag + '-' + phase;
      containers.add(name);
      const probe = fileURLToPath(import.meta.url);
      const result = docker('run', '--rm', '--name', name, ...common,
        '--mount', 'type=bind,source=' + probe + ',target=/probe.mjs,readonly', image,
        'bun', '/probe.mjs', 'fixture', phase, version);
      if (result.status !== 0) throw new Error('fixture-failed');
      report(stage, 'passed');
    }
    stage = 'default-startup';
    const name = tag + '-default';
    containers.add(name);
    invoke('run', '-dit', '--name', name, ...common, image);
    let pcRunning = false;
    for (let i = 0; i < 20 && !pcRunning; i++) {
      await delay(250);
      const top = invoke('top', name, '-eo', 'uid,pid,args');
      pcRunning = top.split('\n').some(line => /^[1-9][0-9]*\s+[0-9]+\s+.*\/pc(?:\s|$)/.test(line.trim()));
    }
    assert.ok(pcRunning);
    assert.equal(invoke('inspect', '--format', '{{.State.Running}} {{json .Args}}', name), 'true ["pc"]');
    assert.match(invoke('exec', name, 'id', '-u'), /^[1-9][0-9]*$/);
    report(stage, 'passed');
  } catch (error) {
    const reason = error?.code === 'ERR_ASSERTION' ? 'assertion-failed' :
      ['docker-command-failed', 'native-engine-platform-mismatch', 'fixture-failed'].includes(error?.message) ? error.message : 'smoke-error';
    report(stage, 'blocked', reason);
    process.exitCode = 1;
  } finally {
    let clean = true;
    if (containers.size) {
      const listed = docker('ps', '-a', '--filter', 'name=' + tag, '--format', '{{.Names}}');
      if (listed.status !== 0) clean = false;
      else for (const name of listed.stdout.trim().split('\n')) {
        if (containers.has(name) && docker('rm', '-f', name).status !== 0) clean = false;
      }
      const remaining = docker('ps', '-a', '--filter', 'name=' + tag, '--format', '{{.Names}}');
      clean &&= remaining.status === 0 && !remaining.stdout.trim();
    }
    if (ownedVolume) {
      clean = docker('volume', 'rm', tag).status === 0 && clean;
      const remaining = docker('volume', 'ls', '--filter', 'label=pilcrow.release-smoke=' + runId, '-q');
      clean &&= remaining.status === 0 && !remaining.stdout.trim();
    }
    if (workspace) await rm(workspace, { recursive: true }).catch(() => { clean = false; });
    report('cleanup', clean ? 'passed' : 'blocked', clean ? undefined : 'disposable-resources-unverified');
    if (!clean) process.exitCode = 1;
  }
}

if (process.argv[2] === 'fixture') await fixture(process.argv[3], process.argv[4]);
else await run(process.argv.slice(2));
