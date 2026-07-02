// Kalender-Sonderzeiten: Berliner Feiertage (simuliertes Backend) + Wochenenden.

export interface Holiday {
  date: Date
  name: string
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

// Anonymer Gregorianischer Algorithmus (Meeus/Jones/Butcher)
export function easterSunday(year: number): Date {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31) // 3 = März, 4 = April
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month - 1, day)
}

// Gesetzliche Feiertage Berlin (inkl. Frauentag; ohne Reformationstag,
// Buß- und Bettag, Fronleichnam — die gelten in anderen Bundesländern).
export function berlinHolidays(year: number): Holiday[] {
  const easter = easterSunday(year)
  const holidays: Holiday[] = [
    { date: new Date(year, 0, 1), name: 'Neujahr' },
    { date: new Date(year, 2, 8), name: 'Internationaler Frauentag' },
    { date: addDays(easter, -2), name: 'Karfreitag' },
    { date: addDays(easter, 1), name: 'Ostermontag' },
    { date: new Date(year, 4, 1), name: 'Tag der Arbeit' },
    { date: addDays(easter, 39), name: 'Christi Himmelfahrt' },
    { date: addDays(easter, 50), name: 'Pfingstmontag' },
    { date: new Date(year, 9, 3), name: 'Tag der Deutschen Einheit' },
    { date: new Date(year, 11, 25), name: '1. Weihnachtstag' },
    { date: new Date(year, 11, 26), name: '2. Weihnachtstag' },
  ]
  return holidays.sort((x, y) => x.date.getTime() - y.date.getTime())
}

// Simuliertes Backend: liefert Feiertage der Region im Zeitraum [from, to)
// asynchron mit künstlicher Latenz — so wie später ein echter API-Call.
export function fetchHolidays(region: 'BE', from: Date, to: Date): Promise<Holiday[]> {
  void region // aktuell wird nur Berlin simuliert
  const years: number[] = []
  for (let y = from.getFullYear(); y <= to.getFullYear(); y++) years.push(y)
  const result = years
    .flatMap(berlinHolidays)
    .filter(h => h.date >= from && h.date < to)
  return new Promise(resolve => setTimeout(() => resolve(result), 300))
}

// Wochenend-Bänder (Sa 00:00 bis Mo 00:00) im Zeitraum [from, to).
// Startet einen Tag vor `from`, damit ein bereits laufendes Wochenende
// (from = Sonntag) mit erfasst wird.
export function weekendRanges(from: Date, to: Date): { start: Date; end: Date }[] {
  const cursor = addDays(from, -1)
  cursor.setHours(0, 0, 0, 0)
  while (cursor.getDay() !== 6) cursor.setDate(cursor.getDate() + 1)

  const ranges: { start: Date; end: Date }[] = []
  while (cursor < to) {
    ranges.push({ start: new Date(cursor), end: addDays(cursor, 2) })
    cursor.setDate(cursor.getDate() + 7)
  }
  return ranges
}
