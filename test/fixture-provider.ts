import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { AgentToolResult, FileEntry, JsonAgentSessionEvent } from '@earendil-works/pi-coding-agent';

const sourceBin = fileURLToPath(new URL('../bin/pilcrow.js', import.meta.url));
const ccRoot = fileURLToPath(new URL('../../../cc/', import.meta.url));

type WireContent = string | readonly { type: string; text?: string }[] | null;
export type WireMessage = { tool_calls?: { id: string }[]; tool_call_id?: string } & (
  | { role: 'tool'; content: string; tool_call_id: string }
  | { role: 'assistant' | 'developer' | 'system' | 'user'; content?: WireContent }
);
export interface WireRequest {
  model: string;
  messages: WireMessage[];
  tools?: { type: string; function: { name: string } }[];
  [key: string]: unknown;
}
type WireUsage = { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number; [key: string]: unknown };
type WireDelta = { role?: 'assistant'; content?: string; tool_calls?: { index: number; id: string; type: 'function'; function: { name: string; arguments: string } }[] };
type StreamStep = { delta: WireDelta; usage?: WireUsage; error?: never };
type ErrorStep = { status?: number; error: { code: string; message: string; type: string } };
type ProviderStep = StreamStep | ErrorStep;
type ScriptStep = ProviderStep | ((request: WireRequest, index: number) => ProviderStep | Promise<ProviderStep>);
type StreamChoice = { index: number; delta: WireDelta; finish_reason: 'tool_calls' | 'stop' | null };
interface FixtureOptions {
  settings?: Record<string, unknown>;
  model?: { id?: string; contextWindow?: number; maxTokens?: number; [key: string]: unknown };
  argv?: readonly string[];
  env?: NodeJS.ProcessEnv;
  scratchRoot?: string;
  candidate?: string;
  candidateWrapper?: { executable: string; args: readonly string[] };
}
interface CommandOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeout?: number;
}
interface CommandResult {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
}
type ToolEndEvent = Omit<Extract<JsonAgentSessionEvent, { type: 'tool_execution_end' }>, 'result'> & { result: AgentToolResult<unknown> };
type FixtureEvent = Exclude<JsonAgentSessionEvent, { type: 'tool_execution_end' }> | ToolEndEvent;
export interface FixtureRun extends CommandResult { events: FixtureEvent[] }

export const text = (content: string, usage?: WireUsage): StreamStep => ({ delta: { content }, usage });

export function toolCall(id: string, name: string, input: unknown, usage?: WireUsage): StreamStep {
  return {
    delta: {
      tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(input) } }],
    },
    usage,
  };
}

export const evalCell = (id: string, code: string, usage?: WireUsage) => toolCall(id, 'codemode', { language: 'js', code }, usage);
export const providerError = (code: string, message: string, status = 400): ErrorStep => ({
  status, error: { code, message, type: 'invalid_request_error' },
});

function parseJsonl<T>(value: string): T[] {
  return value.split(/\r?\n/).filter((line) => line.trim()).map((line) => JSON.parse(line) as T);
}

export async function readJsonl<T = unknown>(file: string): Promise<T[]> {
  return parseJsonl<T>(await readFile(file, 'utf8'));
}

/** Script the provider, not the application. Each step consumes one real HTTP request. */
export async function fixture(t: Pick<TestContext, 'after'>, { settings, model, argv = [], env: extraEnv, scratchRoot, candidate, candidateWrapper }: FixtureOptions = {}) {
  const base = resolve(scratchRoot ?? process.env.PILCROW_TEST_TMPDIR ?? (
    existsSync(join(ccRoot, 'cc.yaml')) ? ccRoot : tmpdir()
  ));
  const root = await mkdtemp(join(base, '.pilcrow-test-'));
  const home = join(root, 'home');
  const cwd = join(root, 'work');
  const agentDir = join(home, '.pi', 'agent');
  const sessionDir = join(root, 'sessions');
  const session = join(sessionDir, 'active.jsonl');
  const temp = join(root, 'tmp');
  const requests: WireRequest[] = [];
  const requestHeaders: IncomingHttpHeaders[] = [];
  const steps: ScriptStep[] = [];
  const failures: unknown[] = [];
  const children = new Set<ChildProcess>();
  const selected = candidate ?? process.env.PILCROW_BIN;
  const executable = selected ? resolve(selected) : 'bun';
  const args = selected ? [...argv] : ['--no-env-file', sourceBin, ...argv];
  const modelDefinition = { id: 'probe', contextWindow: 128_000, maxTokens: 4096, ...model };
  const modelArgs = ['--provider', 'fixture', '--model', modelDefinition.id];
  // Allow executable discovery, but inherit no credentials, provider/proxy settings or Node hooks.
  const env = {
    PATH: [dirname(process.execPath), process.env.PATH].filter(Boolean).join(delimiter),
    HOME: home,
    USERPROFILE: home,
    TMPDIR: temp,
    TMP: temp,
    TEMP: temp,
    XDG_CACHE_HOME: join(home, '.cache'),
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_DATA_HOME: join(home, '.local', 'share'),
    LANG: 'C.UTF-8',
    TERM: 'xterm-256color',
    PI_OFFLINE: '1',
    ...extraEnv,
  };

  const server = createServer(async (req, res) => {
    try {
      if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
        throw new Error(`Unexpected fixture request: ${req.method} ${req.url}`);
      }
      req.setEncoding('utf8');
      let input = '';
      for await (const chunk of req) input += chunk;
      const body = JSON.parse(input) as WireRequest;
      const index = requests.push(body) - 1;
      requestHeaders.push(req.headers);
      const planned = steps.shift();
      if (!planned) throw new Error(`Unexpected fixture completion request ${index + 1}`);
      const step = typeof planned === 'function' ? await planned(body, index) : planned;
      if (step.error) {
        res.writeHead(step.status ?? 400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: step.error }));
        return;
      }
      const usage: WireUsage & { prompt_tokens: number; completion_tokens: number } = {
        prompt_tokens: 100, completion_tokens: 20, ...step.usage,
      };
      usage.total_tokens ??= usage.prompt_tokens + usage.completion_tokens;
      const chunk = { id: `chatcmpl-fixture-${index + 1}`, object: 'chat.completion.chunk', created: 1, model: body.model };
      const data = (payload: { choices: StreamChoice[]; usage?: WireUsage }) => `data: ${JSON.stringify({ ...chunk, ...payload })}\n\n`;
      const choice = (delta: WireDelta, finish_reason: StreamChoice['finish_reason']) => data({ choices: [{ index: 0, delta, finish_reason }] });
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end(
        choice({ role: 'assistant', ...step.delta }, null) +
        choice({}, step.delta.tool_calls ? 'tool_calls' : 'stop') + data({ choices: [], usage }) +
        'data: [DONE]\n\n',
      );
    } catch (error) {
      failures.push(error);
      if (!res.headersSent) res.writeHead(422, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: String(error) } }));
    }
  });

  t.after(async () => {
    try {
      for (const child of children) child.kill('SIGKILL');
      if (server.listening) {
        const closed = new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
        server.closeAllConnections();
        await closed;
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
    if (failures.length) throw new AggregateError(failures, 'Scripted loopback provider failed');
  });

  await Promise.all([agentDir, cwd, sessionDir, temp].map((dir) => mkdir(dir, { recursive: true })));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  const models = {
    providers: { fixture: { baseUrl, api: 'openai-completions', apiKey: 'fixture-only', models: [modelDefinition] } },
  };
  await Promise.all([
    writeFile(join(agentDir, 'models.json'), JSON.stringify(models)),
    writeFile(join(agentDir, 'settings.json'), JSON.stringify({ retry: { enabled: false }, ...settings })),
  ]);

  async function command(cliArgs: readonly string[], { cwd: runCwd = cwd, env: runEnv, timeout = 20_000 }: CommandOptions = {}): Promise<CommandResult> {
    const child = spawn(candidateWrapper?.executable ?? executable, [
      ...(candidateWrapper ? [...candidateWrapper.args, executable] : []), ...args, ...cliArgs,
    ], {
      cwd: runCwd,
      env: { ...env, ...runEnv },
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout,
      killSignal: 'SIGKILL',
    });
    children.add(child);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
    try {
      const [code, signal] = await once(child, 'close') as [CommandResult['code'], CommandResult['signal']];
      return { code, signal, stdout, stderr };
    } finally {
      children.delete(child);
    }
  }

  async function run(prompt: string | string[], extraArgs: readonly string[] = [], options?: CommandOptions): Promise<FixtureRun> {
    const prompts = Array.isArray(prompt) ? prompt : [prompt];
    const result = await command([
      ...modelArgs, '--mode', 'json', '--session-dir', sessionDir, '--session', session,
      ...extraArgs, '--', ...prompts,
    ], options);
    return { ...result, events: parseJsonl<FixtureEvent>(result.stdout) };
  }

  return {
    root, home, cwd, agentDir, sessionDir, session, env, executable, args, modelArgs, requests, requestHeaders, command, run,
    script: (...plan: ScriptStep[]) => { steps.push(...plan); },
    entries: () => readJsonl<FileEntry>(session),
  };
}

// Pi 1.10's public test client launches its JS target with the literal 'node'.
// Route only this exact target to Bun; keep fixture Node children and stock Pi independent.
export async function bunRpcEnvironment(f: Awaited<ReturnType<typeof fixture>>, cli: string) {
  const bin = join(f.root, 'rpc-test-bin');
  await mkdir(bin, { recursive: true });
  const quote = (s: string) => "'" + s.replaceAll("'", "'\\''") + "'";
  if (process.platform === 'win32') throw new Error('Use the native Windows supervisor fixture for Windows CLI coverage');
  await writeFile(join(bin, 'node'), '#!/bin/sh\nif [ "$1" = ' + quote(cli) + ' ]; then unset PILCROW_CONTEXT_FILE PILCROW_BASH_MCP_PORT PILCROW_BASH_MCP_TOKEN NODE_CHANNEL_FD NODE_CHANNEL_SERIALIZATION_MODE; exec bun --no-env-file "$@"; fi\nexec ' + quote(process.execPath) + ' "$@"\n', { mode: 0o700 });
  return { ...f.env, PATH: bin + delimiter + f.env.PATH };
}
