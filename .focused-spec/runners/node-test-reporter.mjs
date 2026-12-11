// Serialize only test outcomes and an aggregate summary from Node's reporter API.
export default async function* (events) {
  for await (const { type, data } of events) {
    if (type === 'test:summary' && !data.file) {
      yield JSON.stringify({ type, counts: data.counts }) + '\n';
    } else if (type === 'test:pass' || type === 'test:fail') {
      const error = data.details?.error;
      const cause = error?.cause ?? error;
      yield JSON.stringify({ type, name: data.name, file: data.file, nesting: data.nesting,
        skip: data.skip, todo: data.todo, diagnostic: cause ? String(cause.stack ?? cause).slice(0, 4096) : undefined }) + '\n';
    }
  }
}
