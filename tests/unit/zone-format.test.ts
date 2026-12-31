import assert from 'node:assert/strict';
import test from 'node:test';
import { formatContentDate, zonedParts } from '../../src/lib/content/date';
import { rssDate } from '../../src/lib/feed';

test('洛杉矶夏令时跳时不改变上海的显示时间、站点地图与 RSS', () => {
  const original = process.env.TZ;
  try {
    process.env.TZ = 'America/Los_Angeles';
    const date = new Date('2026-03-07T18:30:00Z');
    const zone = 'Asia/Shanghai';
    assert.equal(zonedParts(date, zone).hour, 2);
    assert.equal(formatContentDate(date, zone, "yyyy-MM-dd'T'HH:mm:ssxxx"), '2026-03-08T02:30:00+08:00');
    assert.equal(rssDate(date, zone), 'Sun, 08 Mar 2026 02:30:00 +0800');
    assert.equal(rssDate(date, 'UTC'), 'Sat, 07 Mar 2026 18:30:00 +0000');
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});
