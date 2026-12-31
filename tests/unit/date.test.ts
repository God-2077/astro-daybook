import assert from 'node:assert/strict';
import test from 'node:test';

import { localeMeta } from '../../src/i18n/current';
import {
  formatContentDate,
  formatDisplayDate,
  parseContentDate,
  parseContentDateWithPrecision,
} from '../../src/lib/content/date';

const displayDate = (date: Date, timeZone: string) => formatContentDate(date, timeZone, localeMeta.datePatterns.display);

test('naive date is parsed in the configured timezone', () => {
  const shanghai = parseContentDate('2026-10-23 09:12:00', 'Asia/Shanghai', 'test.md', 'date');
  const newYork = parseContentDate('2026-10-23 09:12:00', 'America/New_York', 'test.md', 'date');

  assert.equal(shanghai.toISOString(), '2026-10-23T01:12:00.000Z');
  assert.equal(newYork.toISOString(), '2026-10-23T13:12:00.000Z');
  assert.equal(formatDisplayDate(shanghai, 'Asia/Shanghai'), displayDate(shanghai, 'Asia/Shanghai'));
  assert.equal(formatDisplayDate(newYork, 'America/New_York'), displayDate(newYork, 'America/New_York'));
});

test('date-only values keep the calendar day in the configured timezone', () => {
  const date = parseContentDate('2026-10-12', 'Asia/Shanghai', 'test.md', 'date');
  assert.equal(date.toISOString(), '2026-10-11T16:00:00.000Z');
  assert.equal(formatDisplayDate(date, 'Asia/Shanghai'), displayDate(date, 'Asia/Shanghai'));
  assert.equal(formatDisplayDate(date, 'America/New_York'), displayDate(date, 'America/New_York'));
});

test('ISO values with an offset are absolute instants', () => {
  const date = parseContentDate('2026-10-20T23:30:00+08:00', 'Asia/Shanghai', 'test.md', 'date');
  assert.equal(date.toISOString(), '2026-10-20T15:30:00.000Z');
  assert.equal(formatDisplayDate(date, 'Asia/Shanghai'), displayDate(date, 'Asia/Shanghai'));
  assert.equal(formatContentDate(date, 'Asia/Shanghai', 'yyyy-MM-dd HH:mm'), '2026-10-20 23:30');
});

test('invalid calendar values throw a readable content error', () => {
  assert.throws(() => parseContentDate('2026-02-30', 'Asia/Shanghai', 'bad.md', 'date'), /日期|格式不支持/);
  assert.throws(() => parseContentDate('not-a-date', 'Asia/Shanghai', 'bad.md', 'date'), /日期|格式不支持/);
});

test('diary times distinguish explicit midnight from a date-only value in the site timezone', () => {
  const zone = 'Asia/Shanghai';
  for (const [raw, local, explicit] of [
    ['2027-01-01', '2027-01-01 00:00:00', false],
    [' 2027-01-01 00:00 ', '2027-01-01 00:00:00', true],
    ['2027-01-01 00:00:00', '2027-01-01 00:00:00', true],
    ['2027-01-01 00:00:01', '2027-01-01 00:00:01', true],
    ['2027-01-01 00:00:59', '2027-01-01 00:00:59', true],
    ['2027-01-01 00:01:00', '2027-01-01 00:01:00', true],
    ['2026-12-31 23:59:59', '2026-12-31 23:59:59', true],
    ['2026-12-31T16:00:03Z', '2027-01-01 00:00:03', true],
    ['2027-01-01T00:00:02+08:00', '2027-01-01 00:00:02', true],
    ['2026-12-31T11:00:02-05:00', '2027-01-01 00:00:02', true],
    ['2027-01-31T18:00:00+01:00', '2027-02-01 01:00:00', true],
  ] as const) {
    const { date, hasExplicitTime } = parseContentDateWithPrecision(raw, zone, 'test.md', 'date');
    assert.equal(hasExplicitTime, explicit, raw);
    assert.equal(formatContentDate(date, zone, 'yyyy-MM-dd HH:mm:ss'), local, raw);
  }
});

test('a Date without source text keeps the date-only fallback only at exact site midnight', () => {
  const parse = (iso: string) => parseContentDateWithPrecision(new Date(iso), 'Asia/Shanghai', 'test.md', 'date');
  assert.equal(parse('2026-12-31T16:00:00Z').hasExplicitTime, false);
  assert.equal(parse('2026-12-31T16:00:01Z').hasExplicitTime, true);
  assert.equal(parse('2026-12-31T16:00:00.001Z').hasExplicitTime, true);
});
