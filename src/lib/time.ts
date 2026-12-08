// Kazakhstan time helpers. Since 1 March 2024 Kazakhstan uses a single zone, UTC+5,
// without DST. We use a fixed offset so results do not depend on the tz database
// of the server or browser. All instants are stored in UTC (timestamptz).

export const KZ_OFFSET_MIN = 5 * 60;
export const KZ_TZ_LABEL = 'Астана, UTC+5';
const MS_MIN = 60_000;
const MS_DAY = 86_400_000;

const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const WEEKDAYS_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const WEEKDAYS_LONG = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];

export type DateInput = Date | string | number;

function toDate(d: DateInput): Date {
  return d instanceof Date ? d : new Date(d);
}

/** A Date whose UTC fields equal Kazakhstan wall-clock fields. Internal only. */
function shifted(d: DateInput): Date {
  return new Date(toDate(d).getTime() + KZ_OFFSET_MIN * MS_MIN);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Kazakhstan calendar day key, e.g. "2026-12-07". */
export function kzDayKey(d: DateInput = new Date()): string {
  const s = shifted(d);
  return `${s.getUTCFullYear()}-${pad(s.getUTCMonth() + 1)}-${pad(s.getUTCDate())}`;
}

/** UTC instant of 00:00 Kazakhstan time on the given day key. */
export function kzDayStart(dayKey: string): Date {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) - KZ_OFFSET_MIN * MS_MIN);
}

export function addDays(dayKey: string, n: number): string {
  return kzDayKey(new Date(kzDayStart(dayKey).getTime() + n * MS_DAY));
}

/** Day of week of a Kazakhstan day key, 0 = Sunday. */
export function kzWeekday(dayKey: string): number {
  return new Date(kzDayStart(dayKey).getTime() + KZ_OFFSET_MIN * MS_MIN).getUTCDay();
}

/** Monday of the Kazakhstan week containing the instant / day. */
export function kzWeekStart(d: DateInput = new Date()): string {
  const key = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : kzDayKey(d);
  const dow = kzWeekday(key);
  return addDays(key, dow === 0 ? -6 : 1 - dow);
}

export function dayDiff(a: string, b: string): number {
  return Math.round((kzDayStart(b).getTime() - kzDayStart(a).getTime()) / MS_DAY);
}

/** Parse a `datetime-local` value entered in Kazakhstan time ("2026-12-07T18:30"). */
export function parseKzLocal(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  return new Date(Date.UTC(y, mo - 1, d, h, mi) - KZ_OFFSET_MIN * MS_MIN);
}

/** Inverse of parseKzLocal, for default values of inputs. */
export function toKzLocalInput(d: DateInput): string {
  const s = shifted(d);
  return `${kzDayKey(d)}T${pad(s.getUTCHours())}:${pad(s.getUTCMinutes())}`;
}

export function formatTime(d: DateInput): string {
  const s = shifted(d);
  return `${pad(s.getUTCHours())}:${pad(s.getUTCMinutes())}`;
}

export function formatDate(d: DateInput, opts: { weekday?: boolean; year?: boolean } = {}): string {
  const s = shifted(d);
  let out = `${s.getUTCDate()} ${MONTHS_GEN[s.getUTCMonth()]}`;
  if (opts.year) out += ` ${s.getUTCFullYear()}`;
  if (opts.weekday) out = `${WEEKDAYS_LONG[s.getUTCDay()]}, ${out}`;
  return out;
}

export function formatDateTime(d: DateInput): string {
  return `${formatDate(d)}, ${formatTime(d)}`;
}

/** A moment relative to now. Server pages render per request, so this is not a render-purity concern. */
export const fromNow = (ms: number) => new Date(Date.now() + ms);

export function formatDayKey(dayKey: string, opts: { weekday?: boolean; year?: boolean } = {}): string {
  return formatDate(kzDayStart(dayKey), opts);
}

export function monthTitle(year: number, monthIndex: number): string {
  return `${MONTHS_NOM[monthIndex]} ${year}`;
}

export function weekdayShort(dayKey: string): string {
  return WEEKDAYS_SHORT[kzWeekday(dayKey)];
}

export function relativeFromNow(d: DateInput, now: Date = new Date()): string {
  const diffMin = Math.round((toDate(d).getTime() - now.getTime()) / MS_MIN);
  const abs = Math.abs(diffMin);
  if (abs < 1) return 'сейчас';
  let core: string;
  if (abs < 60) core = `${abs} мин`;
  else if (abs < 60 * 24) core = `${Math.round(abs / 60)} ч`;
  else core = `${Math.round(abs / 60 / 24)} дн`;
  return diffMin > 0 ? `через ${core}` : `${core} назад`;
}

export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
