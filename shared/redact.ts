// Takes payment card and identity document numbers out of a text before it leaves for the AI model.
export const REMOVED = '[removed]';

/** A space (also non-breaking), dot, dash or en dash, or the line break of a wrapped line. */
const GAP = '(?:[ \\u00a0.\\u2013-]|\\r?\\n)';
/**
 * The ways card numbers are written: in one piece, 4-4-4-4(-3), 4-6-5 and 4-6-4. Each is looked for at
 * every start, so that a number written next to a card does not hide it. All have a fixed longest
 * length, so the search stays linear.
 */
const CARD_LAYOUTS = [
  '\\d{13,19}',
  `\\d{4}(?:${GAP}\\d{4}){3}`,
  `\\d{4}(?:${GAP}\\d{4}){3}${GAP}\\d{3}`,
  `\\d{4}${GAP}\\d{6}${GAP}\\d{4,5}`,
].map((layout) => new RegExp(`(?<!\\d)(?=(${layout})(?!\\d))`, 'g'));

/** One kind of separator throughout; only a line break may stand in for it. */
function hasOneSeparator(written: string): boolean {
  const separators = written.replace(/\u00a0/g, ' ').match(/[ .\u2013-]/g);
  return new Set(separators).size <= 1;
}

/** The check digit rule that every payment card number follows. */
function passesLuhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const digit = Number(digits[digits.length - 1 - i]);
    const doubled = i % 2 === 1 ? digit * 2 : digit;
    sum += doubled > 9 ? doubled - 9 : doubled;
  }
  return sum % 10 === 0;
}

type Span = { start: number; end: number };

function cardSpans(text: string): Span[] {
  return CARD_LAYOUTS.flatMap((layout) =>
    Array.from(text.matchAll(layout), ({ index, 1: written = '' }) => ({ index, written })),
  )
    .filter(({ written }) => hasOneSeparator(written) && passesLuhn(written.replace(/\D/g, '')))
    .map(({ index, written }) => ({ start: index, end: index + written.length }))
    .sort((a, b) => a.start - b.start || b.end - a.end);
}

function removeCards(text: string): string {
  let result = '';
  let kept = 0;
  for (const { start, end } of cardSpans(text)) {
    if (start < kept) continue;
    result += text.slice(kept, start) + REMOVED;
    kept = end;
  }
  return result + text.slice(kept);
}

/** English, Dutch, German, French, Italian and Spanish names of passports and identity documents. */
const DOCUMENT_LABEL = [
  'passport',
  'paspoort',
  'reisepass',
  'pass(?=[ -]?(?:nummer|nr))',
  'passeport',
  'passaporto',
  'pasaporte',
  '(?:personal)?ausweis',
  'identiteits(?:kaart|bewijs|document)',
  'reisdocument',
  'identity (?:card|document)',
  'travel document',
  'document (?=number|no\\b|nr\\b)',
  "(?:carte|pièce) (?:nationale )?d['’]identité",
  "(?:carta|documento) d(?:['’]| di )identità",
  '(?:documento (?:nacional )?|carnet )de identidad',
  '\\bID[ -]?(?=(?:card|kaart|number|no|nr|document)\\b)',
  '\\bDNI\\b',
  '\\bNIE\\b',
].join('|');
/**
 * The words and punctuation that may stand between a label and its number. A full stop belongs only to an
 * abbreviation: anywhere else it ends the sentence, and the number after it is about something else.
 */
const LABEL_FILLER =
  '(?:\\s|[:#=/()|°º&-]|(?:no|nos|nr|nrs|n|num)\\.|\\.(?!\\s)|(?:numbers?|nos?|nrs?|n|num|nummers?|numéros?|numeros?|números?|card|kaart|document|id|is|of|van|von|de|di|del|holder|expiry|expires|expiration|date|and)(?!\\p{L})){0,40}';
/** A name may stand between "Passport:" and the number. */
const HOLDER_NAME = "(?<=:[ \\t]{0,4})(?:[\\p{L}'’-]{1,30}[ \\t]{1,4}){1,4}";
const MONTH = '(?:jan|feb|mar|maa|apr|may|mai|mei|jun|jul|aug|sep|oct|okt|nov|dec|dez)[a-z]{0,9}';
/** 12-05-2027, 2027-05-12, 12 May 2027 and May 2027 are never document numbers. */
const DATE_SHAPE = `(?:\\d{1,4}[-. ]\\d{1,2}[-. ]\\d{1,4}|(?:\\d{1,2}[- ]?)?${MONTH}[- ]?\\d{2,4})(?![A-Z0-9])`;
/** A number with at least one digit, so that "passport required" is left alone. */
const DOCUMENT_NUMBER = `(?!${DATE_SHAPE})(?:[A-Z]{1,3}[ -])?(?!${DATE_SHAPE})(?=[A-Z-]{0,19}\\d)[A-Z0-9-]{5,20}(?![A-Z0-9])`;
/** "A1234567, B7654321" */
const MORE_NUMBERS = `(?:[ \\t]{0,4}(?:[,;/&]|and|en|und|et|y|e)\\s{1,4}${DOCUMENT_NUMBER}){0,9}`;
const LABELLED_DOCUMENT = new RegExp(
  `((?:${DOCUMENT_LABEL})\\p{L}{0,20}${LABEL_FILLER})(${HOLDER_NAME})??(${DOCUMENT_NUMBER}${MORE_NUMBERS})`,
  'giu',
);
const EACH_NUMBER = new RegExp(DOCUMENT_NUMBER, 'giu');

/** Words before the number count as a name only when each starts with a capital. */
function removeDocumentNumbers(found: string, label: string, name = '', numbers = ''): string {
  if (name.trim() && !/^(?:\p{Lu}\S*\s+)+$/u.test(name)) return found;
  return label + name + numbers.replace(EACH_NUMBER, REMOVED);
}

/** Booking references are kept: only card numbers and numbers named as a document are taken out. */
export function redactSensitive(text: string): string {
  return removeCards(text.replace(LABELLED_DOCUMENT, removeDocumentNumbers));
}
