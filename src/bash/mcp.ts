import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, request, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ExtensionAPI, ExtensionToolContext } from '@earendil-works/pi-coding-agent';
import type { Diagnostics } from '../diagnostics.js';

export const mcpPort = 'PILCROW_BASH_MCP_PORT';
export const mcpToken = 'PILCROW_BASH_MCP_TOKEN';
const requestLimit = 64 * 1024;
const replyLimit = 1024 * 1024;
const helperTimeoutMs = 120_000;
const help = '  pc mcp tools <server> [<tool>]       List tools or show one input schema\n' +
  '  pc mcp call <server> <tool> <json>   Call a tool and print its JSON result\n' +
  'These commands require an active Pilcrow Bash tool invocation.\n';
const unavailable = 'MCP tool is not available in this Bash invocation.';

type Query = { op: 'tools'; server: string; tool?: string } |
  { op: 'call'; server: string; tool: string; args: Record<string, unknown> };
type Reply = { ok: true; value: unknown } | { ok: false; error: string };
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const name = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 256 && !/[\x00-\x1f\x7f]/.test(v);
function parseQuery(value: unknown): Query {
  if (!object(value) || !name(value.server)) throw new Error('Invalid MCP request.');
  if (value.op === 'tools' && (value.tool === undefined || name(value.tool)))
    return { op: 'tools', server: value.server, tool: value.tool };
  if (value.op === 'call' && name(value.tool) && object(value.args))
    return { op: 'call', server: value.server, tool: value.tool, args: value.args };
  throw new Error('Invalid MCP request.');
}

function nativeCatalog(pi: ExtensionAPI) {
  return pi.getAllTools().filter(t => t.sourceInfo.path === 'builtin:mcp' &&
    t.namespace?.name.startsWith('mcp__') && t.name.startsWith(t.namespace.name + '__') &&
    t.namespace.aliases?.length === 1 && (t.exposure === 'codemode' || t.exposure === 'deferred' ||
      (t.exposure === 'direct' && pi.getActiveTools().includes(t.name))));
}

export function bashMcpHint(pi: ExtensionAPI): string | undefined {
  if (!pi.getActiveTools().includes('bash')) return;
  const names = [...new Set(nativeCatalog(pi).map(t => t.namespace!.aliases![0]))].sort();
  if (!names.length) return;
  const listed: string[] = [];
  for (const n of names) {
    const item = JSON.stringify(n);
    if ([...listed, item].join(', ').length > 512) break;
    listed.push(item);
  }
  return 'MCP from Bash: pc mcp tools <server> [<tool>] lists tools or shows a schema; ' +
    "pc mcp call <server> <tool> '<JSON>' invokes one. Servers: " + listed.join(', ') +
    (listed.length < names.length ? ' (+' + (names.length - listed.length) + ' more).' : '.');
}

async function readJson(input: IncomingMessage, limit: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of input) {
    length += chunk.length;
    if (length > limit) throw new Error('MCP message exceeds the size limit.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function openBashMcp(pi: ExtensionAPI, ctx: ExtensionToolContext, diagnostics: Diagnostics, parent: AbortSignal | undefined) {
  const allowed = () => {
    const catalog = new Map(nativeCatalog(pi).map(t => [t.name, t.namespace!.aliases![0]]));
    return ctx.tools.flatMap(t => {
      const server = catalog.get(t.name);
      if (!server || !t.label.startsWith(server + '/')) return [];
      return [{ server, name: t.label.slice(server.length + 1), tool: t }];
    });
  };
  if (!allowed().length) return;
  const token = randomBytes(32).toString('hex');
  const credential = Buffer.from('Bearer ' + token);
  const controller = new AbortController();
  const signal = parent ? AbortSignal.any([parent, controller.signal]) : controller.signal;
  signal.throwIfAborted();
  let pending = 0;
  async function dispatch(input: Query, signal: AbortSignal): Promise<Reply> {
    const tools = allowed().filter(t => t.server === input.server);
    const match = input.tool === undefined ? undefined : tools.find(t => t.name === input.tool);
    if (input.op === 'tools') {
      if (!tools.length || (input.tool !== undefined && !match)) return { ok: false, error: unavailable };
      const describe = ({ name, tool }: typeof tools[number]) => ({ name, description: tool.description.split(/\r?\n/, 1)[0].slice(0, 240) });
      return { ok: true, value: match ? { ...describe(match), inputSchema: match.tool.parameters } : tools.map(describe) };
    }
    const finish = diagnostics.start('mcp.bash.dispatch');
    try {
      signal.throwIfAborted();
      if (!match) { finish('denied', 'tool_policy'); return { ok: false, error: unavailable }; }
      const { result, isError } = await ctx.executeTool(match.tool.name, input.args, { signal });
      signal.throwIfAborted();
      const value = result.structuredContent ?? { content: result.content, ...(isError ? { isError: true } : {}) };
      finish(isError ? (result.structuredContent === undefined ? 'denied' : 'error') : 'success',
        isError && result.structuredContent === undefined ? 'tool_policy' : undefined);
      // Preserve a structured server error, but send dispatcher denials to stderr.
      if (isError && result.structuredContent === undefined) {
        return { ok: false, error: result.content.filter(p => p.type === 'text').map(p => p.text).join('\n').slice(0, 1000) || unavailable };
      }
      return { ok: true, value: isError && object(value) ? { ...value, isError: true } : value };
    } catch {
      finish(signal.aborted ? 'aborted' : 'error', signal.aborted ? 'cancelled' : 'runtime_failure');
      return { ok: false, error: unavailable };
    }
  }
  const server = createServer({ headersTimeout: 5000, requestTimeout: 5000, connectionsCheckingInterval: 1000 }, (req, res) => {
    const auth = Buffer.from(req.headers.authorization ?? '');
    if (signal.aborted || req.method !== 'POST' || req.url !== '/' || auth.length !== credential.length ||
        !timingSafeEqual(auth, credential) || pending >= 16) {
      res.writeHead(403, { Connection: 'close' }).end();
      return;
    }
    pending++;
    const client = new AbortController();
    const requestSignal = AbortSignal.any([signal, client.signal]);
    const onClose = () => client.abort();
    res.once('close', onClose);
    const bodyTimer = setTimeout(() => req.destroy(), 5000);
    const callTimer = setTimeout(() => client.abort(), helperTimeoutMs);
    void (async () => {
      let reply: Reply;
      try {
        const body = await readJson(req, requestLimit);
        clearTimeout(bodyTimer);
        requestSignal.throwIfAborted();
        reply = await dispatch(parseQuery(body), requestSignal);
      } catch { reply = { ok: false, error: 'Invalid, oversized or expired MCP request.' }; }
      finally {
        clearTimeout(bodyTimer);
        clearTimeout(callTimer);
        res.off('close', onClose);
        pending--;
      }
      if (res.destroyed || signal.aborted) return;
      let payload = JSON.stringify(client.signal.aborted ? { ok: false, error: 'Bash MCP request timed out.' } : reply);
      if (Buffer.byteLength(payload) > replyLimit) payload = JSON.stringify({ ok: false, error: 'MCP result exceeds the size limit.' });
      res.writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' }).end(payload);
    })().catch(() => res.destroy());
  });
  server.maxConnections = 20;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    controller.abort();
    signal.removeEventListener('abort', close);
    server.close();
    server.closeAllConnections();
  };
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    signal.throwIfAborted();
    signal.addEventListener('abort', close, { once: true });
    return { env: { [mcpPort]: String((server.address() as AddressInfo).port), [mcpToken]: token }, close };
  } catch (error) { close(); throw error; }
}

export async function bashMcpCommand(args: string[]): Promise<number | undefined> {
  if (args[0] !== 'mcp') return;
  const [op, ...rest] = args.slice(1);
  if (op !== 'tools' && op !== 'call') return;
  if (rest[0] === '--help' || rest[0] === '-h') { process.stdout.write(help); return 0; }
  try {
    const [server, tool, json] = rest;
    if (op === 'tools' ? rest.length < 1 || rest.length > 2 : rest.length !== 3)
      throw new Error('Usage: pc mcp tools <server> [<tool>] or pc mcp call <server> <tool> <json>.');
    const port = Number(process.env[mcpPort]);
    const token = process.env[mcpToken];
    if (!Number.isInteger(port) || port < 1 || port > 65535 || !token || !/^[a-f0-9]{64}$/.test(token))
      throw new Error('This command requires an active Pilcrow Bash tool invocation with MCP access.');
    const payload: unknown = op === 'call' ? JSON.parse(json) : undefined;
    if (op === 'call' && !object(payload)) throw new Error('Arguments must be a valid JSON object.');
    const input = parseQuery({ op, server, tool, ...(op === 'call' ? { args: payload } : {}) });
    const body = JSON.stringify(input);
    if (Buffer.byteLength(body) > requestLimit) throw new Error('MCP arguments exceed the size limit.');
    const reply = await new Promise<unknown>((resolve, reject) => {
      // An explicit numeric loopback address and Node's direct HTTP client do not discover system proxies.
      const req = request({ host: '127.0.0.1', port, agent: false, method: 'POST', headers: {
        Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
      } }, res => {
        if (res.statusCode !== 200) { res.resume(); reject(new Error(unavailable)); return; }
        void readJson(res, replyLimit).then(resolve, reject);
      });
      const deadline = setTimeout(() => req.destroy(new Error('Bash MCP request timed out.')), helperTimeoutMs);
      req.once('close', () => clearTimeout(deadline));
      req.once('error', error => reject(new Error(error.message === 'Bash MCP request timed out.' ? error.message : unavailable)));
      req.end(body);
    });
    if (!object(reply) || reply.ok !== true) throw new Error(object(reply) && typeof reply.error === 'string' ? reply.error : unavailable);
    process.stdout.write(JSON.stringify(reply.value) + '\n');
    return object(reply.value) && reply.value.isError === true ? 1 : 0;
  } catch (error) {
    process.stderr.write('pc: ' + (error instanceof SyntaxError ? 'Arguments must be a valid JSON object.' : (error as Error).message) + '\n');
    return 1;
  }
}

// Adapt only the pinned Pi MCP help frame; keep its management commands and options.
export function installMcpHelp(): () => void {
  const log = console.log;
  console.log = function (...args: unknown[]) {
    if (args.length === 1 && typeof args[0] === 'string' && /^  pi mcp add <server>/m.test(args[0])) {
      args[0] = args[0].replace(/^  pi mcp /gm, '  pc mcp ') + '\n\nSession-only commands:\n' + help.trimEnd();
    }
    return Reflect.apply(log, console, args);
  };
  return () => { console.log = log; };
}
