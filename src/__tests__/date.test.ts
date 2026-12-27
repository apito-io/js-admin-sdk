import {
  apitoDateWhere,
  apitoDayKey,
  apitoDayRange,
  apitoInstantRange,
  apitoTimeZoneOffset,
  formatApitoDate,
  parseApitoDate,
  startOfApitoDay,
} from '../date';

const tz = { timeZone: 'Asia/Dhaka' };

describe('Apito DATE values', () => {
  it('reads every stored shape as the same instant', () => {
    const want = Date.parse('2026-12-27T04:30:00Z');
    expect(parseApitoDate('2026-12-27T04:30:00Z', tz)?.getTime()).toBe(want);
    expect(parseApitoDate('2026-12-27T10:30:00+06:00', tz)?.getTime()).toBe(want);
    expect(parseApitoDate('2026-12-27 10:30:00 +0600 +0600', tz)?.getTime()).toBe(want);
    expect(parseApitoDate('2026-12-27 10:30:00', tz)?.getTime()).toBe(want);
    expect(parseApitoDate('2026-12-27T10:30', tz)?.getTime()).toBe(want);
  });

  it('reads date-only as midnight of that day in the zone', () => {
    expect(parseApitoDate('2026-12-27', tz)?.toISOString()).toBe('2026-12-26T18:00:00.000Z');
    expect(apitoDayKey(parseApitoDate('2026-12-27', tz)!, tz)).toBe('2026-12-27');
  });

  it('returns null for empty or unreadable values', () => {
    expect(parseApitoDate('', tz)).toBeNull();
    expect(parseApitoDate(null, tz)).toBeNull();
    expect(parseApitoDate('not a date', tz)).toBeNull();
  });

  it('writes ISO with the zone offset', () => {
    expect(formatApitoDate('2026-12-26T19:05:09Z', tz)).toBe('2026-12-27T01:05:09+06:00');
    expect(formatApitoDate(new Date('2026-12-26T19:05:09.120Z'), { ...tz, milliseconds: true })).toBe(
      '2026-12-27T01:05:09.120+06:00',
    );
    expect(formatApitoDate('2026-07-01T12:00:00Z', { timeZone: 'America/New_York' })).toBe(
      '2026-07-01T08:00:00-04:00',
    );
    expect(formatApitoDate('2026-01-01T12:00:00Z', { timeZone: 'UTC' })).toBe('2026-01-01T12:00:00+00:00');
    expect(apitoTimeZoneOffset('2026-12-27T00:00:00Z', tz)).toBe(360);
  });

  it('builds whole-day bounds in the zone (the shape apps already send)', () => {
    expect(apitoDayRange('2026-12-26T19:00:00Z', undefined, tz)).toEqual([
      '2026-12-27T00:00:00+06:00',
      '2026-12-27T23:59:59+06:00',
    ]);
    expect(apitoDayRange('2026-12-01', '2026-12-31', tz)).toEqual([
      '2026-12-01T00:00:00+06:00',
      '2026-12-31T23:59:59+06:00',
    ]);
  });

  it('builds instant spans and where clauses', () => {
    const start = startOfApitoDay('2026-12-27T10:00:00+06:00', tz);
    const end = startOfApitoDay('2026-12-27T10:00:00+06:00', { ...tz, addDays: 1 });
    const between = apitoInstantRange(start, end, tz);
    expect(between).toEqual(['2026-12-27T00:00:00+06:00', '2026-12-27T23:59:59+06:00']);
    expect(apitoDateWhere('date', between)).toEqual({ date: { between } });
  });

  it('keeps calendar days across DST', () => {
    const [from, to] = apitoDayRange('2026-03-08', '2026-03-08', { timeZone: 'America/New_York' });
    expect(from).toBe('2026-03-08T00:00:00-05:00');
    expect(to).toBe('2026-03-08T23:59:59-04:00');
  });
});
