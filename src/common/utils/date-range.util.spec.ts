import { dayRange, weekRange, yearRange } from './date-range.util';

describe('date-range util (Africa/Addis_Ababa, UTC+3)', () => {
  beforeAll(() => {
    delete process.env.APP_UTC_OFFSET_MINUTES;
  });

  it('week runs Monday to Sunday', () => {
    const r = weekRange('2026-12-09'); // a Wednesday
    expect(r.fromDate).toBe('2026-12-07');
    expect(r.toDate).toBe('2026-12-13');
    expect(r.start.toISOString()).toBe('2026-12-06T21:00:00.000Z'); // Monday 00:00 at UTC+3
  });

  it('Sunday belongs to the week that started on the previous Monday', () => {
    expect(weekRange('2026-12-13').fromDate).toBe('2026-12-07');
    expect(weekRange('2026-12-14').fromDate).toBe('2026-12-14');
  });

  it('day range covers exactly 24 hours of local time', () => {
    const r = dayRange('2026-12-10');
    expect(r.start.toISOString()).toBe('2026-12-09T21:00:00.000Z');
    expect(r.end.getTime() - r.start.getTime()).toBe(86_400_000);
  });

  it('year covers 1 January to 31 December', () => {
    const r = yearRange(2026);
    expect(r.fromDate).toBe('2026-01-01');
    expect(r.toDate).toBe('2026-12-31');
  });

  it('rejects impossible dates', () => {
    expect(() => dayRange('2026-02-30')).toThrow();
    expect(() => weekRange('not-a-date')).toThrow();
  });

  it('defaults to the current week/year/day when no value is given', () => {
    const now = Date.now();
    const w = weekRange();
    expect(w.start.getTime()).toBeLessThanOrEqual(now);
    expect(w.end.getTime()).toBeGreaterThan(now);
    expect(yearRange().start.getTime()).toBeLessThanOrEqual(now);
    expect(dayRange().end.getTime()).toBeGreaterThan(now);
  });
});
