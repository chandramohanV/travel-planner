// Where dictated words go.
import { describe, expect, it } from 'vitest';
import { dictate, type Dictation } from '../shared/dictation';

const at = (value: string, cursor = value.length): Pick<Dictation, 'value' | 'start' | 'end'> => ({
  value,
  start: cursor,
  end: cursor,
});
const run = (change: Partial<Dictation>) =>
  dictate({ ...at(''), spoken: 'buy water', mode: 'insert', maxLength: 100, ...change });

describe('dictate', () => {
  it('fills an empty field', () => {
    expect(run({}).value).toBe('buy water');
    expect(run({ mode: 'lines' }).value).toBe('buy water');
  });

  it('inserts at the cursor with spaces around', () => {
    expect(run({ ...at('Please today', 6) }).value).toBe('Please buy water today');
  });

  it('starts a new line for each dictation in a multi-line field', () => {
    expect(run({ ...at('Get keys'), mode: 'lines' }).value).toBe('Get keys\nbuy water');
    expect(run({ ...at('Get keys\n'), mode: 'lines' }).value).toBe('Get keys\nbuy water');
    expect(run({ ...at('One\nTwo', 3), mode: 'lines' }).value).toBe('One\nbuy water\nTwo');
  });

  it('replaces a selection and a whole search', () => {
    expect(run({ value: 'eat soup', start: 4, end: 8 }).value).toBe('eat buy water');
    expect(run({ ...at('old search'), mode: 'replace' }).value).toBe('buy water');
  });

  it('cuts what does not fit and keeps what was typed', () => {
    expect(run({ ...at('abc'), maxLength: 7 })).toEqual({ value: 'abc buy', cursor: 7, isCut: true });
    expect(run({ ...at('abcdefg'), maxLength: 7 })).toEqual({ value: 'abcdefg', cursor: 7, isCut: true });
  });

  it('changes nothing when nothing was said', () => {
    expect(run({ ...at('abc'), spoken: '  ' }).value).toBe('abc');
  });
});
