// Where dictated words go in a text field, without ever losing what was typed.
export type Dictation = {
  /** The field as it is now, with the selection the words go into. */
  value: string;
  start: number;
  end: number;
  spoken: string;
  /** `replace` for a search box; `lines` for a field where each point has its own line. */
  mode: 'insert' | 'lines' | 'replace';
  maxLength: number;
};

export type Dictated = { value: string; cursor: number; isCut: boolean };

/** Spaces between the words and their neighbours, so that nothing runs together. */
function around(before: string, after: string): [string, string] {
  return [before && !/\s$/.test(before) ? ' ' : '', after && !/^[\s.,;:!?]/.test(after) ? ' ' : ''];
}

function lineBreaks(before: string, after: string): [string, string] {
  return [before && !before.endsWith('\n') ? '\n' : '', after && !after.startsWith('\n') ? '\n' : ''];
}

export function dictate({ value, start, end, spoken, mode, maxLength }: Dictation): Dictated {
  const words = spoken.trim();
  if (!words) return { value, cursor: end, isCut: false };
  const isReplacing = mode === 'replace';
  let before = isReplacing ? '' : value.slice(0, start);
  let after = isReplacing ? '' : value.slice(end);
  if (mode === 'lines') {
    before = before.replace(/[ \t]+$/, '');
    after = after.replace(/^[ \t]+/, '');
  }
  const [lead, trail] = mode === 'lines' ? lineBreaks(before, after) : around(before, after);
  const room = Math.max(0, maxLength - before.length - after.length - lead.length - trail.length);
  const fitting = words.slice(0, room).trimEnd();
  if (!fitting) return { value, cursor: end, isCut: true };
  const head = before + lead + fitting;
  return { value: head + trail + after, cursor: head.length, isCut: fitting.length < words.length };
}
