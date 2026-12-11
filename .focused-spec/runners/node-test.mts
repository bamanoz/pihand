import { readFile, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { runBoundedProcess, type RunnerPlugin, type ResolveRequest, type RunRequest, type ResolvedTarget, type TargetResult } from 'focused-spec/runner';

const reporter = fileURLToPath(new URL('./node-test-reporter.mjs', import.meta.url));
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);

async function contained(root: string, name: string) {
  const file = await realpath(resolve(root, name));
  const path = relative(root, file);
  if (!path || isAbsolute(path) || path === '..' || path.startsWith('..' + sep)) {
    throw new Error('test path escapes the project root: ' + name);
  }
  return file;
}

async function select(request: ResolveRequest | RunRequest, selector: string): Promise<ResolvedTarget> {
  request.signal.throwIfAborted();
  const match = /^(test\/[\w-]+\.test\.ts)::([^\r\n\0]+)$/.exec(selector);
  if (!match || match[0] !== selector) throw new Error('expected test/<file>.test.ts::<exact title>');
  const [, path, title] = match;
  const root = await realpath(request.projectRoot);
  const file = await contained(root, path);
  const text = await readFile(file, { encoding: 'utf8', signal: request.signal });
  // Use the project's TypeScript parser; a comment, string, or nested call is not a declaration.
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const bindings = new Set(tree.statements.flatMap(statement =>
    ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier) &&
    statement.moduleSpecifier.text === 'node:test' && statement.importClause?.name && !statement.importClause.isTypeOnly
      ? [statement.importClause.name.text] : []));
  const cases = tree.statements.filter(statement => {
    if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) return false;
    const { expression, arguments: [name] } = statement.expression;
    return ts.isIdentifier(expression) && bindings.has(expression.text) && name &&
      (ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) && name.text === title;
  });
  if (cases.length !== 1) throw new Error('expected one literal top-level Node test, found ' + cases.length + ': ' + title);
  const line = tree.getLineAndCharacterOfPosition(cases[0].getStart(tree)).line + 1;
  return { selector, targetId: selector, displayName: title, source: { path, line } };
}

type TestEvent = { type: 'test:pass' | 'test:fail'; file: string; name: string; nesting: number;
  skip?: boolean | string; todo?: boolean | string; diagnostic?: string };
type Report = TestEvent | { type: 'test:summary'; counts: { tests: number; passed: number } };

async function execute(request: RunRequest, target: ResolvedTarget): Promise<TargetResult> {
  const selected = await select(request, target.selector);
  if (selected.targetId !== target.targetId || !selected.source) throw new Error('test identity changed');
  const root = await realpath(request.projectRoot);
  let file: string;
  try { file = await contained(root, 'dist/' + selected.source.path.replace(/\.ts$/, '.js')); }
  catch (error) { throw new Error('cannot find compiled test; run npm run build: ' + errorText(error)); }
  const name = selected.displayName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const run = await runBoundedProcess(process.execPath,
    ['--test', '--test-reporter=' + reporter, '--test-name-pattern=^' + name + '$', file], {
      cwd: root, signal: request.signal, outputLimit: 256 * 1024, diagnosticLimit: 8192,
      env: { ...process.env, NODE_OPTIONS: undefined, NODE_TEST_CONTEXT: undefined },
    });
  const events = run.stdout.trim().split('\n').map(line => JSON.parse(line) as Report);
  const summary = events.filter(event => event.type === 'test:summary');
  const outcomes = events.filter(event => event.type !== 'test:summary');
  const matches = outcomes.filter(event => event.file === file &&
    event.name === selected.displayName && event.nesting === 0);
  const event = matches.length === 1 ? matches[0] : undefined;
  const counts = summary.length === 1 ? summary[0].counts : undefined;
  const result = (status: TargetResult['status'], diagnostic?: string): TargetResult => ({ targetId: target.targetId, status, ...(diagnostic !== undefined && { diagnostic }) });
  if (counts?.tests === 1 && event?.type === 'test:pass' && run.code === 0) {
    if (event.skip || event.todo) return result('skip', String(event.skip || event.todo));
    if (counts.passed === 1) return result('pass');
  }
  if (event?.diagnostic) return result('fail', event.diagnostic);
  return result('fail', outcomes.find(e => e.type === 'test:fail' && e.diagnostic)?.diagnostic ??
    (run.stderr.trim() || 'Node did not report exactly one passing selected test (exit ' + run.code + ')'));
}

export default {
  apiVersion: 1,
  async resolve(request) {
    const targets = [];
    const errors = [];
    for (const selector of request.selectors) {
      try { targets.push(await select(request, selector)); }
      catch (error) { errors.push({ selector, message: errorText(error) }); }
    }
    return { targets, errors };
  },
  async run(request) {
    const results: TargetResult[] = [];
    for (const target of request.targets) {
      request.signal.throwIfAborted();
      try { results.push(await execute(request, target)); }
      catch (error) { results.push({ targetId: target.targetId, status: 'fail', diagnostic: errorText(error) }); }
    }
    return { results };
  },
} satisfies RunnerPlugin;
