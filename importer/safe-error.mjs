// Public repositories have public logs. Only messages written in this project
// (SafeError) may be printed. Anything else, such as a JSON parser error that quotes
// what it was reading, is reduced to an error type and a place in the code.
export class SafeError extends Error { constructor(message, extra) { super(message); this.name = 'SafeError'; Object.assign(this, extra); } }

const KNOWN = new Set(['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError', 'EvalError', 'AggregateError', 'DOMException']);

export function publicMessage(e) {
  if (e instanceof SafeError) return e.message;
  const kind = KNOWN.has(e?.constructor?.name) ? e.constructor.name : 'Error';
  // Only fixed project file names and line numbers are taken from the stack, never its text.
  const at = /\/(importer\/(?:import|sleeper|transform|audit|safe-error)\.mjs|site\/js\/(?:crypto|engine)\.js):(\d{1,5}):\d+\)?$/m.exec(String(e?.stack ?? ''));
  return `Unexpected ${kind}${at ? ` at ${at[1]} line ${at[2]}` : ''}. Details are hidden because this log may be public.`;
}

export function guardProcess(prefix) {
  const stop = (e) => { console.error(`${prefix}${publicMessage(e)}`); process.exit(1); };
  process.on('uncaughtException', stop); process.on('unhandledRejection', stop);
  return stop;
}
