// Takes payment card and identity document numbers out of a text before it leaves for the AI model.
export const REMOVED = '[removed]';

const MIN_CARD_DIGITS = 13;
const MAX_CARD_DIGITS = 19;
/** Digits, possibly in groups separated by one space or dash. */
const DIGIT_GROUPS = /\d+(?:[ -]\d+)*/g;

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

function isCardNumber(digits: string): boolean {
  return digits.length >= MIN_CARD_DIGITS && digits.length <= MAX_CARD_DIGITS && passesLuhn(digits);
}

/** Where a card number that starts with this group ends, preferring the longest; 0 when none does. */
function cardEnd(parts: string[], start: number): number {
  for (let end = parts.length; end > start; end -= 2) {
    const digits = parts
      .slice(start, end)
      .filter((_, i) => i % 2 === 0)
      .join('');
    if (isCardNumber(digits)) return end;
  }
  return 0;
}

/** Looks at every run of whole groups, so that a number written next to a card does not hide it. */
function removeCards(run: string): string {
  // Groups at the even places, separators at the odd ones.
  const parts = run.split(/([ -])/);
  let result = '';
  let start = 0;
  while (start < parts.length) {
    const end = cardEnd(parts, start);
    result += (end ? REMOVED : parts[start]) ?? '';
    const next = end || start + 1;
    result += parts[next] ?? '';
    start = next + 1;
  }
  return result;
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
/** The words and punctuation that may stand between a label and its number. */
const LABEL_FILLER =
  '(?:\\s|[.:#=/()|°º-]|(?:number|no|nr|n|num|nummer|numéro|numero|número|card|kaart|document|id|is|of|van|von|de|di|del|holder)(?!\\p{L}))*';
/** A number with at least one digit, so that "passport required" is left alone. */
const DOCUMENT_NUMBER = '(?:[A-Z]{1,3}[ -])?(?=[A-Z-]*\\d)[A-Z0-9-]{5,20}(?![A-Z0-9])';
const LABELLED_DOCUMENT = new RegExp(
  `((?:${DOCUMENT_LABEL})\\p{L}*${LABEL_FILLER})${DOCUMENT_NUMBER}`,
  'giu',
);

/** Booking references are kept: only card numbers and numbers named as a document are taken out. */
export function redactSensitive(text: string): string {
  return text.replace(LABELLED_DOCUMENT, `$1${REMOVED}`).replace(DIGIT_GROUPS, removeCards);
}
