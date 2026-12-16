type WriteCallback = (error: Error | null | undefined) => void;

// Pi 1.9 emits the heading and command in one write. Adapt only that frame;
// keep Pi's quoting, profile flags and session selector unchanged.
const quitHint = /^((?:\x1b\[[\d;]*m)*To resume this session:(?:\x1b\[[\d;]*m)*\r?\n)pi(?= --)/;

// The root CLI help is a single Pi-generated block, including extension flags.
const helpTitle = /^((?:\x1b\[[\d;]*m)*)pi((?:\x1b\[[\d;]*m)*) - AI coding assistant with read, bash, edit, write tools/;

const builtInTools = /^((?:\x1b\[[\d;]*m)*Built-in Tool Names:(?:\x1b\[[\d;]*m)*)(\r?\n)(?: {2}[\w-]+ +-[^\r\n]*\r?\n)+/m;
const stockToolExamples = /^ {2}# Read-only mode \(no file modifications possible\)\r?\n {2}pc --tools read,grep,find,ls[^\r\n]*\r?\n\r?\n {2}# Add codemode to the default tools\r?\n {2}pc --tools \+codemode/m;

export function installCliCommandHints({ help = false } = {}): () => void {
  const stdout = process.stdout;
  if (!help && !stdout.isTTY) return () => {};
  const write = stdout.write;
  const log = console.log;
  if (help) console.log = function (...args: unknown[]) {
    if (args.length === 1 && typeof args[0] === 'string' && helpTitle.test(args[0])) stdout.write(args[0] + '\n');
    else Reflect.apply(log, console, args);
  };
  stdout.write = function (chunk: string | Uint8Array, encodingOrCallback?: BufferEncoding | WriteCallback, callback?: WriteCallback): boolean {
    let output = chunk;
    if (typeof chunk === 'string') {
      if (help && helpTitle.test(chunk)) {
        output = chunk.replace(helpTitle, '$1pc$2 - Pilcrow, a Pi profile with Bash and Codemode')
          .replace(/^ {2}pi(?= |$)/gm, '  pc')
          .replace(builtInTools, (_block, heading: string, newline: string) => [
            heading,
            '  bash       - Run commands in a persistent Bash shell',
            '  codemode   - Run JavaScript or Python and call available tools',
            '',
          ].join(newline))
          .replace(stockToolExamples, '  # Select only Bash and Codemode (no MCP tools)\n  pc --no-mcp --tools bash,codemode')
          .replace('  pc --tools read,bash,codemode,\'mcp__radius__*\'', '  pc --tools bash,codemode,"mcp__radius__*"')
          .replace('  pc --exclude-tools ask_question', '  pc --exclude-tools codemode');
      } else if (stdout.isTTY) {
        output = chunk.replace(quitHint, '$1pc');
      }
    }
    return typeof encodingOrCallback === 'string'
      ? write.call(stdout, output, encodingOrCallback, callback)
      : Reflect.apply(write, stdout, [output, encodingOrCallback]);
  };
  return () => { stdout.write = write; if (help) console.log = log; };
}
