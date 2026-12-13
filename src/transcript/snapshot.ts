import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { convertToLlm } from '@earendil-works/pi-coding-agent';
import { makeTranscriptDirectory } from './ownership.js';

type Conversation = Parameters<typeof convertToLlm>[0];
type Message = ReturnType<typeof convertToLlm>[number];
type Assistant = Extract<Message, { role: 'assistant' }>;
type Block = Assistant['content'][number] | Extract<Message, { role: 'toolResult' }>['content'][number];
type Editable = Exclude<Message, { role: 'system' }>;
type RecordValue = Record<string, unknown>;
type Reference = { type: 'ref'; id: string };
type WireBlock = { type: 'text'; text: string } | { type: 'image'; mimeType: string; data: string } |
  { type: 'toolCall'; id: string; name: string; arguments: RecordValue } | Reference;
type WireMessage = { role: Editable['role']; source?: string; content: WireBlock[]; toolCallId?: string; toolName?: string };
type Source = { wire: WireMessage; native: Editable; opaque: Map<string, Assistant['content'][number]> };
export const contextFileEnv = 'PILCROW_CONTEXT_FILE';
export const contextByteLimit = 64 * 1024 * 1024;
const messageLimit = 100_000;
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const zeroUsage = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } });
export class InvalidTranscript extends Error {
  constructor() { super('Invalid, stale, or oversized working transcript. The previous context is unchanged.'); }
}
function invalid(): never { throw new InvalidTranscript(); }
const object = (v: unknown): v is RecordValue => typeof v === 'object' && v !== null && !Array.isArray(v);
const exact = (v: RecordValue, keys: string[]) => Object.keys(v).every(key => keys.includes(key));
const idString = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 512 && !/[\x00-\x1f\x7f]/.test(v);
function jsonDepth(value: unknown, depth = 0): void {
  if (depth > 48 || (typeof value === 'number' && !Number.isFinite(value))) invalid();
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) jsonDepth(child, depth + 1);
  }
}
const imageMime = /^image\/[a-z0-9][a-z0-9.+-]{0,62}$/i;
function imageData(data: string): boolean {
  // Bound first via the envelope. Avoid a recursive regexp on large base64 images.
  if (data.length === 0 || data.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(data)) return false;
  const pad = data.indexOf('=');
  return pad === -1 || data.slice(pad) === '=' || data.slice(pad) === '==';
}
function encode(message: Editable, source: string): Source {
  const opaque = new Map<string, Assistant['content'][number]>();
  const content = typeof message.content === 'string' ? [{ type: 'text' as const, text: message.content }] : message.content;
  const blocks = content.map((block, index): WireBlock => {
    if (block.type === 'text' && !block.textSignature) return { type: 'text', text: block.text };
    if (block.type === 'image') return { type: 'image', data: block.data, mimeType: block.mimeType };
    if (block.type === 'toolCall' && !block.thoughtSignature && !block.namespace && !block.argumentsError)
      return { type: 'toolCall', id: block.id, name: block.name, arguments: block.arguments };
    const id = source + ':' + index;
    opaque.set(id, block as Assistant['content'][number]);
    return { type: 'ref', id };
  });
  return { native: message, opaque, wire: { role: message.role, source, content: blocks,
    ...(message.role === 'toolResult' ? { toolCallId: message.toolCallId, toolName: message.toolName } : {}) } };
}
function validateBlock(block: unknown, role: Editable['role'], source: Source | undefined, usedRefs: Set<string>) {
  if (!object(block)) return invalid();
  if (block.type === 'text' && exact(block, ['type', 'text']) && typeof block.text === 'string')
    return { type: 'text' as const, text: block.text };
  if (block.type === 'image' && role !== 'assistant' && exact(block, ['type', 'data', 'mimeType']) &&
      typeof block.mimeType === 'string' && imageMime.test(block.mimeType) && typeof block.data === 'string' && imageData(block.data))
    return { type: 'image' as const, data: block.data, mimeType: block.mimeType };
  if (block.type === 'toolCall' && role === 'assistant' && exact(block, ['type', 'id', 'name', 'arguments']) &&
      idString(block.id) && idString(block.name) && object(block.arguments))
    return { type: 'toolCall' as const, id: block.id, name: block.name, arguments: block.arguments } as Block;
  if (block.type === 'ref' && exact(block, ['type', 'id']) && typeof block.id === 'string' && !usedRefs.has(block.id)) {
    const entry = source?.opaque.get(block.id);
    if (entry && (role === 'assistant' || entry.type === 'text')) { usedRefs.add(block.id); return entry; }
  }
  return invalid();
}
export interface TranscriptRevision { prefix: Editable[]; }
export function validateToolBatches(messages: readonly Message[]): void {
  const seen = new Set<string>();
  const expected: { id: string; name: string }[] = [];
  let index = 0;
  for (const message of messages) {
    if (message.role === 'toolResult') {
      const call = expected[index++];
      if (!call || call.id !== message.toolCallId || call.name !== message.toolName) invalid();
      continue;
    }
    if (message.role === 'system') continue;
    if (index !== expected.length) invalid();
    index = 0; expected.length = 0;
    if (message.role !== 'assistant') continue;
    for (const block of message.content) if (block.type === 'toolCall') {
      if (seen.has(block.id)) invalid();
      seen.add(block.id); expected.push(block);
    }
  }
  if (index !== expected.length) invalid();
}
export class TranscriptSnapshot {
  readonly revision = randomUUID();
  readonly bytes: Buffer;
  readonly hash: string;
  #sources = new Map<string, Source>();
  constructor(messages: Conversation, private readonly model: Pick<Assistant, 'provider' | 'api' | 'model'>) {
    const eligible = convertToLlm(messages).filter((message): message is Editable => message.role !== 'system' &&
      !(message.role === 'assistant' && ['error', 'aborted'].includes(message.stopReason)));
    if (eligible.length > messageLimit) invalid();
    const items = eligible.map((message, index) => {
      const id = String(index + 1), source = encode(message, id);
      this.#sources.set(id, source); return source.wire;
    });
    this.bytes = Buffer.from(JSON.stringify({ version: 1, revision: this.revision, messages: items }));
    if (this.bytes.length > contextByteLimit) invalid();
    this.hash = digest(this.bytes);
  }
  read(bytes: Buffer): TranscriptRevision | undefined {
    if (bytes.length > contextByteLimit) invalid();
    if (digest(bytes) === this.hash) return undefined;
    let parsed: unknown;
    try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { return invalid(); }
    jsonDepth(parsed);
    if (!object(parsed) || !exact(parsed, ['version', 'revision', 'messages']) || parsed.version !== 1 ||
        parsed.revision !== this.revision || !Array.isArray(parsed.messages) || parsed.messages.length > messageLimit) invalid();
    const usedSources = new Set<string>();
    const usedRefs = new Set<string>();
    const prefix = parsed.messages.map((item: unknown): Editable => {
      if (!object(item) || !exact(item, ['role', 'source', 'content', 'toolCallId', 'toolName']) ||
          (item.role !== 'user' && item.role !== 'assistant' && item.role !== 'toolResult') || !Array.isArray(item.content)) return invalid();
      const role = item.role;
      let source: Source | undefined;
      if ('source' in item) {
        if (typeof item.source !== 'string' || usedSources.has(item.source)) invalid();
        source = this.#sources.get(item.source);
        if (!source || source.native.role !== role) invalid();
        usedSources.add(item.source);
      }
      const content = item.content.map(block => validateBlock(block, role, source, usedRefs));
      const original = source?.native;
      const timestamp = original?.timestamp ?? Date.now();
      if (role !== 'toolResult' && ('toolCallId' in item || 'toolName' in item)) invalid();
      if (role === 'assistant') {
        if (content.some(block => block.type === 'image')) invalid();
        const identity = original?.role === 'assistant' ? { api: original.api, provider: original.provider, model: original.model } : this.model;
        return { role, content: content as Assistant['content'], ...identity, timestamp, usage: zeroUsage(),
          stopReason: content.some(block => block.type === 'toolCall') ? 'toolUse' : 'stop' };
      }
      if (content.some(block => block.type !== 'text' && block.type !== 'image')) invalid();
      const visible = content as Extract<Editable, { role: 'toolResult' }>['content'];
      if (role === 'user') return { role, content: visible, timestamp };
      if (!idString(item.toolCallId) || !idString(item.toolName)) return invalid();
      if (original?.role === 'toolResult' && (original.toolCallId !== item.toolCallId || original.toolName !== item.toolName)) invalid();
      return { role, content: visible, timestamp, toolCallId: item.toolCallId, toolName: item.toolName,
        isError: original?.role === 'toolResult' && original.isError };
    });
    validateToolBatches(prefix);
    return { prefix };
  }
}

export interface TranscriptFile { path: string; read(): Promise<TranscriptRevision | undefined>; close(): Promise<void>; }
export async function materializeTranscript(snapshot: TranscriptSnapshot, root = tmpdir()): Promise<TranscriptFile> {
  const directory = makeTranscriptDirectory(root, 'draft');
  const path = join(directory, 'transcript.json');
  const original = await lstat(directory);
  const identity = async () => {
    const current = await lstat(directory);
    return current.isDirectory() && current.ino === original.ino && current.dev === original.dev &&
      current.uid === original.uid && (current.mode & 0o077) === 0;
  };
  let closed = false;
  const close = async () => {
    closed = true;
    if (await identity().catch(() => false)) await rm(directory, { recursive: true, force: true });
  };
  try {
    if (!await identity()) invalid();
    await writeFile(path, snapshot.bytes, { flag: 'wx', mode: 0o600 });
    return { path, close, async read() {
      if (closed) return invalid();
      try {
        if (!await identity()) return invalid();
        const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        try {
          const stat = await file.stat();
          if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== original.uid || stat.size > contextByteLimit) return invalid();
          // The private directory also protects editor-created replacement files.
          const buffer = Buffer.allocUnsafe(stat.size + 1);
          let offset = 0;
          while (offset < buffer.length) {
            const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, offset);
            if (!bytesRead) break;
            offset += bytesRead;
          }
          const after = await file.stat(), atPath = await lstat(path);
          if (offset !== stat.size || after.size !== stat.size || after.mtimeMs !== stat.mtimeMs || after.ctimeMs !== stat.ctimeMs ||
              atPath.ino !== stat.ino || atPath.dev !== stat.dev || atPath.nlink !== 1 || !await identity()) return invalid();
          return snapshot.read(buffer.subarray(0, offset));
        } finally { await file.close(); }
      } catch { return invalid(); }
    } };
  } catch (error) { await close(); throw error; }
}
