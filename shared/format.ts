// Turns calendar dates into the wording used on screen. Pure, and independent of the device's language.
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTH_LENGTH = 3;

function parts(date: string) {
  const value = new Date(`${date}T00:00:00Z`);
  return {
    day: value.getUTCDate(),
    month: MONTHS[value.getUTCMonth()] ?? '',
    year: value.getUTCFullYear(),
    weekday: WEEKDAYS[value.getUTCDay()] ?? '',
  };
}

export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/** "10 April" */
export function formatDay(date: string): string {
  const { day, month } = parts(date);
  return `${day} ${month}`;
}

/** "Sat 10 April" */
export function formatWeekday(date: string): string {
  return `${parts(date).weekday} ${formatDay(date)}`;
}

/** "10 Apr" */
export function formatShortDay(date: string): string {
  const { day, month } = parts(date);
  return `${day} ${month.slice(0, SHORT_MONTH_LENGTH)}`;
}

/** "Sun 18 Apr" */
export function formatShortWeekday(date: string): string {
  return `${parts(date).weekday} ${formatShortDay(date)}`;
}

/** "April 2027" */
export function formatMonth(date: string): string {
  const { month, year } = parts(date);
  return `${month} ${year}`;
}

/** "Sat 10 April at 14:00", from a local YYYY-MM-DDTHH:mm. */
export function formatDateTime(local: string): string {
  const [date = '', time = ''] = local.split('T');
  return `${formatWeekday(date)} at ${time}`;
}

type RangeStyle = { weekday?: boolean; year?: boolean };

/** "10 to 18 April", naming the month or year of the start only when it differs from the end. */
export function formatRange(start: string, end: string, style: RangeStyle = {}): string {
  const from = parts(start);
  const to = parts(end);
  const sameYear = from.year === to.year;
  const sameMonth = sameYear && from.month === to.month;
  const prefix = (weekday: string) => (style.weekday ? `${weekday} ` : '');

  let first = `${prefix(from.weekday)}${from.day}`;
  if (!sameMonth) first += ` ${from.month}`;
  if (!sameYear) first += ` ${from.year}`;
  const last = `${prefix(to.weekday)}${to.day} ${to.month}`;
  const showYear = style.year || !sameYear;
  return `${first} to ${last}${showYear ? ` ${to.year}` : ''}`;
}
