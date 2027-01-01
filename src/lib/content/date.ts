import { isValid } from 'date-fns';
import { fromZonedTime } from 'date-fns-tz';

import { localeMeta } from '../../i18n/current';
import { ContentError } from '../errors';

const NAIVE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/;
const OFFSET_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.(\d{1,9}))?(Z|[+-]\d{2}:?\d{2})$/;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function invalid(file: string, field: string, value: unknown, reason: string): never {
  throw new ContentError(file, `${field} 的值 ${JSON.stringify(value)} ${reason}`);
}

/**
 * 按站点时区解析内容日期。
 *
 * 支持：
 * - `YYYY-MM-DD`（视为该时区当天 00:00:00）
 * - `YYYY-MM-DD HH:mm:ss`
 * - 带偏移量的 ISO 8601（`Z` 或 `+08:00`）
 *
 * 不带时区的值使用 `timeZone` 解释，带偏移量时保留其绝对时刻。
 */
export function parseContentDate(value: unknown, timeZone: string, file: string, field: string): Date {
  return parseContentDateWithPrecision(value, timeZone, file, field).date;
}

/** 在日期归一化前区分纯日期和显式午夜，两者可以对应同一时刻。 */
export function parseContentDateWithPrecision(
  value: unknown,
  timeZone: string,
  file: string,
  field: string,
): { date: Date; hasExplicitTime: boolean } {
  if (value instanceof Date) {
    if (!isValid(value)) invalid(file, field, value, '不是有效日期');
    // Date 已丢失原始精度，仅站点当地的整点午夜按纯日期兼容。
    const { hour, minute, second } = zonedParts(value, timeZone);
    return { date: value, hasExplicitTime: hour !== 0 || minute !== 0 || second !== 0 || value.getMilliseconds() !== 0 };
  }
  if (typeof value !== 'string') {
    invalid(file, field, value, '必须是日期字符串');
  }

  const raw = value.trim();
  if (raw.length === 0) invalid(file, field, value, '不能为空');

  const naive = NAIVE_RE.exec(raw);
  if (naive) {
    const [, yearText, monthText, dayText, hourText = '00', minuteText = '00', secondText = '00'] = naive;
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    const hour = Number(hourText);
    const minute = Number(minuteText);
    const second = Number(secondText);

    if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month) || hour > 23 || minute > 59 || second > 59) {
      invalid(file, field, value, '不是有效日期');
    }

    const local = `${yearText}-${monthText}-${dayText}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`;
    const date = fromZonedTime(local, timeZone);
    if (!isValid(date)) invalid(file, field, value, `无法按 ${timeZone} 解析`);
    return { date, hasExplicitTime: naive[4] !== undefined };
  }

  const offset = OFFSET_RE.exec(raw);
  if (offset) {
    const normalized = raw.replace(' ', 'T');
    const date = new Date(normalized);
    if (!isValid(date)) invalid(file, field, value, '不是有效日期');
    return { date, hasExplicitTime: true };
  }

  invalid(file, field, value, '格式不支持（应为 YYYY-MM-DD、YYYY-MM-DD HH:mm:ss 或带偏移量的 ISO 8601）');
}

// 直接读取站点时区字段，避免宿主 Date 把夏令时跳过的墙钟时间自动推后一小时。
const formatters = new Map<string, Intl.DateTimeFormat>();
function wallClock(date: Date, timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
      timeZoneName: 'longOffset',
    });
    formatters.set(timeZone, formatter);
  }
  return Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
}

const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const weekdays = 'Sun Mon Tue Wed Thu Fri Sat'.split(' ');

/** 站点语言包、sitemap 和 RSS 使用的日期格式。 */
export function formatContentDate(date: Date, timeZone: string, pattern: string): string {
  const fields = wallClock(date, timeZone);
  const offset = fields.timeZoneName.slice(3) || '+00:00';
  const tokens: Record<string, string> = {
    yyyy: fields.year.padStart(4, '0'),
    MMM: months[Number(fields.month) - 1],
    MM: fields.month,
    dd: fields.day,
    d: String(Number(fields.day)),
    EEE: fields.weekday,
    HH: fields.hour,
    mm: fields.minute,
    ss: fields.second,
    xxx: offset,
    xx: offset.replace(':', ''),
    "'T'": 'T',
  };
  return pattern.replace(/yyyy|MMM?|dd?|EEE|HH|mm|ss|xxx?|'T'/g, (token) => tokens[token]);
}

export interface ZonedDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
}

export function zonedParts(date: Date, timeZone: string): ZonedDateParts {
  const fields = wallClock(date, timeZone);
  return {
    year: Number(fields.year),
    month: Number(fields.month),
    day: Number(fields.day),
    hour: Number(fields.hour),
    minute: Number(fields.minute),
    second: Number(fields.second),
    weekday: weekdays.indexOf(fields.weekday),
  };
}

export function weekdayLabel(weekday: number): string {
  return localeMeta.weekdays[weekday] ?? '';
}

export function formatDisplayDate(date: Date, timeZone: string): string {
  return formatContentDate(date, timeZone, localeMeta.datePatterns.display);
}

export function formatDisplayDateTime(date: Date, timeZone: string): string {
  return formatContentDate(date, timeZone, localeMeta.datePatterns.dateTime);
}

export function formatMonthDay(date: Date, timeZone: string): string {
  return formatContentDate(date, timeZone, localeMeta.datePatterns.monthDay);
}

export function formatMonth(date: Date, timeZone: string): string {
  return formatContentDate(date, timeZone, localeMeta.datePatterns.month);
}

/** 2026 · 十月 */
export function monthLabel(date: Date, timeZone: string): string {
  const parts = zonedParts(date, timeZone);
  return localeMeta.monthLabel(parts.year, localeMeta.months[parts.month - 1] ?? '');
}

/** 2026 年 10 月 */
export function monthTitle(date: Date, timeZone: string): string {
  const parts = zonedParts(date, timeZone);
  return localeMeta.monthTitle(parts.year, parts.month, localeMeta.months[parts.month - 1] ?? '');
}
