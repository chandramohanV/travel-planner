// The browser reports a half-filled date and time as empty, which would silently save nothing.
export const PARTIAL_DATE_TIME = 'Fill in both the date and the time, or leave both empty.';

export function isPartlyFilled(input: HTMLInputElement | null): boolean {
  return input?.validity.badInput ?? false;
}
