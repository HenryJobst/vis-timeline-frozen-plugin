import { describe, it, expect } from 'vitest'
import { easterSunday, berlinHolidays, fetchHolidays, weekendRanges } from './holidays'

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

describe('easterSunday', () => {
  it('berechnet Ostersonntag 2026 (5. April)', () => {
    expect(iso(easterSunday(2026))).toBe('2026-04-05')
  })

  it('berechnet Ostersonntag 2025 (20. April)', () => {
    expect(iso(easterSunday(2025))).toBe('2025-04-20')
  })
})

describe('berlinHolidays', () => {
  const h2026 = berlinHolidays(2026)
  const byName = new Map(h2026.map(h => [h.name, iso(h.date)]))

  it('enthält alle 10 Berliner Feiertage', () => {
    expect(h2026).toHaveLength(10)
  })

  it('enthält den Berlin-spezifischen Internationalen Frauentag am 8. März', () => {
    expect(byName.get('Internationaler Frauentag')).toBe('2026-03-08')
  })

  it('leitet bewegliche Feiertage von Ostern ab', () => {
    expect(byName.get('Karfreitag')).toBe('2026-04-03')
    expect(byName.get('Ostermontag')).toBe('2026-04-06')
    expect(byName.get('Christi Himmelfahrt')).toBe('2026-05-14')
    expect(byName.get('Pfingstmontag')).toBe('2026-05-25')
  })

  it('enthält keine Feiertage anderer Bundesländer (z.B. Reformationstag)', () => {
    expect(h2026.some(h => iso(h.date) === '2026-10-31')).toBe(false)
    expect(h2026.some(h => h.name === 'Buß- und Bettag')).toBe(false)
  })
})

describe('fetchHolidays', () => {
  it('liefert async nur Feiertage im angefragten Zeitraum (inkl. Jahreswechsel)', async () => {
    const result = await fetchHolidays('BE', new Date(2026, 9, 1), new Date(2027, 0, 2))
    expect(result.map(h => h.name)).toEqual([
      'Tag der Deutschen Einheit',
      '1. Weihnachtstag',
      '2. Weihnachtstag',
      'Neujahr',
    ])
  })
})

describe('weekendRanges', () => {
  it('liefert Sa-00:00-bis-Mo-00:00-Bänder im Zeitraum', () => {
    // 1.7.2026 ist ein Mittwoch
    const ranges = weekendRanges(new Date(2026, 6, 1), new Date(2026, 6, 15))
    expect(ranges.map(r => [iso(r.start), iso(r.end)])).toEqual([
      ['2026-07-04', '2026-07-06'],
      ['2026-07-11', '2026-07-13'],
    ])
    for (const r of ranges) {
      expect(r.start.getDay()).toBe(6)
      expect(r.start.getHours()).toBe(0)
    }
  })

  it('erfasst ein bereits laufendes Wochenende, wenn from ein Sonntag ist', () => {
    // 5.7.2026 ist ein Sonntag
    const ranges = weekendRanges(new Date(2026, 6, 5), new Date(2026, 6, 8))
    expect(ranges.map(r => [iso(r.start), iso(r.end)])).toEqual([
      ['2026-07-04', '2026-07-06'],
    ])
  })
})
