# Wochenend-/Feiertags-Hervorhebung Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Beide vis-timeline-Instanzen färben Wochenenden (Sa/So) und Berliner Feiertage über die Hintergrundfarbe ein; die Tages-Achse der oberen (frozen) Timeline dient als Legende und zeigt Feiertagsnamen als Tooltip.

**Architecture:** Ein neues Kalendermodul `src/holidays.ts` liefert Berliner Feiertage über ein simuliertes async Backend (`fetchHolidays` → Promise mit Delay) sowie lokal berechnete Wochenend-Zeiträume. `App.vue` fügt beides als `type:'background'`-Items ins gemeinsame `DataSet` ein (ohne Gruppe → volle Höhe in beiden Timelines). Die Achsen-Legende wird per DOM-Dekoration nach jedem Repaint gesetzt: Achsen-Zellen werden positionsbasiert (Fenster + Zellmitte) auf Datum gemappt — locale- und zoomstufen-unabhängig.

**Tech Stack:** Vue 3 (`<script setup>`), vis-timeline 8.x (standalone), vis-data (DataSet/DataView), Vitest (neu), TypeScript, Vite.

## Global Constraints

- Farben exakt: Wochenende `#eceef1`, Feiertag `#ffe3e3`.
- Feiertag gewinnt über Wochenende (Band-z-index und CSS-Reihenfolge).
- Feiertags-Tooltip (Feiertagsname) **nur** an der oberen Achse (Legende), nirgends sonst.
- Region: Berlin (`'BE'`) — 10 gesetzliche Feiertage inkl. Internationaler Frauentag (8. März); **kein** Reformationstag, Buß- und Bettag, Fronleichnam.
- Backend-Simulation asynchron: Promise mit ≥250 ms künstlicher Latenz.
- UI-Texte und Code-Kommentare auf Deutsch (bestehender Stil).
- Background-Items dürfen Drag&Drop, Kontextmenü und Selektion nicht stören (`pointer-events: none`).
- Bestehendes Verhalten (D&D, Modal, Scroll-Sync, Spaltenbreiten-Sync) bleibt unverändert.

---

### Task 1: Kalendermodul `holidays.ts` mit Vitest (TDD)

**Files:**
- Create: `src/holidays.ts`
- Create: `src/holidays.test.ts`
- Modify: `package.json` (devDependency `vitest`, Script `test`)

**Interfaces:**
- Consumes: nichts (reines Datenmodul).
- Produces:
  - `interface Holiday { date: Date; name: string }`
  - `easterSunday(year: number): Date`
  - `berlinHolidays(year: number): Holiday[]`
  - `fetchHolidays(region: 'BE', from: Date, to: Date): Promise<Holiday[]>`
  - `weekendRanges(from: Date, to: Date): { start: Date; end: Date }[]`
  - `addDays(date: Date, days: number): Date`

- [ ] **Step 1: Vitest installieren und Test-Script anlegen**

```bash
npm install -D vitest
```

In `package.json` unter `"scripts"` ergänzen:

```json
"test": "vitest run"
```

- [ ] **Step 2: Fehlschlagende Tests schreiben**

Datei `src/holidays.test.ts` komplett anlegen:

```ts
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
```

- [ ] **Step 3: Tests laufen lassen — müssen fehlschlagen**

Run: `npm test`
Expected: FAIL — `Cannot find module './holidays'` (bzw. "Failed to resolve import").

- [ ] **Step 4: Minimale Implementierung schreiben**

Datei `src/holidays.ts` komplett anlegen:

```ts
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
```

- [ ] **Step 5: Tests laufen lassen — müssen bestehen**

Run: `npm test`
Expected: PASS — 8 Tests grün.

- [ ] **Step 6: Commit**

```bash
git add src/holidays.ts src/holidays.test.ts package.json package-lock.json
git commit -m "feat: Kalendermodul mit Berliner Feiertagen (simuliertes Backend) und Wochenend-Bändern"
```

---

### Task 2: Background-Bänder in beiden Timelines (App.vue)

**Files:**
- Modify: `src/App.vue` (Script: Imports, Item-Typ, DataViews, Band-Erzeugung; Style: Band-CSS)

**Interfaces:**
- Consumes: `fetchHolidays`, `weekendRanges`, `addDays`, `Holiday` aus Task 1.
- Produces:
  - `holidayNameByDate: Map<string, string>` (Key: `` `${year}-${monthIndex}-${day}` ``) — wird in Task 3 von der Achsen-Legende gelesen.
  - `loadHolidays(): void` — wird in Task 3 um den Legende-Refresh ergänzt.
  - CSS-Klassen `bg-weekend` / `bg-holiday` auf den Background-Items.

- [ ] **Step 1: Import ergänzen**

In `src/App.vue`, nach der Zeile `import type { Booking } from './bookingData'`:

```ts
import { fetchHolidays, weekendRanges, addDays } from './holidays'
```

- [ ] **Step 2: Item-Typ einführen und DataViews für Background-Items öffnen**

Den bestehenden Block (DataSet + beide DataViews) ersetzen. Alt:

```ts
const sharedItems = new DataSet(
  bookings.map(b => ({
    id: b.id,
    group: b.group,
    content: b.content,
    start: b.start,
    end: b.end,
    title: b.guestName,
    className: b.group === UNASSIGNED_GROUP ? 'item-unassigned' : '',
  }))
)
const frozenItems = new DataView(sharedItems, {
  filter: (item) => item.group === UNASSIGNED_GROUP,
})
const scrollItems = new DataView(sharedItems, {
  filter: (item) => item.group !== UNASSIGNED_GROUP,
})
```

Neu:

```ts
// Gemeinsamer Item-Typ: Buchungen + Background-Bänder (Wochenende/Feiertag)
interface TimelineItem {
  id: number | string
  group?: number
  content: string
  start: Date
  end: Date
  title?: string
  className?: string
  type?: 'background'
}

const sharedItems = new DataSet<TimelineItem>(
  bookings.map(b => ({
    id: b.id,
    group: b.group,
    content: b.content,
    start: b.start,
    end: b.end,
    title: b.guestName,
    className: b.group === UNASSIGNED_GROUP ? 'item-unassigned' : '',
  }))
)
// Background-Items ohne Gruppe erscheinen in beiden Timelines über die
// volle Höhe — die Filter lassen sie deshalb immer durch.
const frozenItems = new DataView(sharedItems, {
  filter: (item) => item.type === 'background' || item.group === UNASSIGNED_GROUP,
})
const scrollItems = new DataView(sharedItems, {
  filter: (item) => item.type === 'background' || item.group !== UNASSIGNED_GROUP,
})
```

- [ ] **Step 3: Wochenend-Bänder sofort, Feiertage async einfügen**

Direkt nach dem `scrollGroups`-Statement (`const scrollGroups = new DataSet(rooms)`) einfügen:

```ts
// --- Wochenend-/Feiertags-Hervorhebung ---
// Abdeckung: ±180 Tage um heute — deckt den zoombaren Bereich (zoomMax 90 Tage) ab.
const HIGHLIGHT_DAYS = 180
const highlightToday = new Date()
highlightToday.setHours(0, 0, 0, 0)
const highlightFrom = addDays(highlightToday, -HIGHLIGHT_DAYS)
const highlightTo = addDays(highlightToday, HIGHLIGHT_DAYS)

// Wochenenden sind lokal berechenbar — sofort als Background-Bänder einfügen.
sharedItems.add(
  weekendRanges(highlightFrom, highlightTo).map((r, i) => ({
    id: `weekend-${i}`,
    start: r.start,
    end: r.end,
    type: 'background' as const,
    className: 'bg-weekend',
    content: '',
  }))
)

// Feiertagsname pro Datum (Key: `${jahr}-${monatsIndex}-${tag}`) — für die Achsen-Legende.
const holidayNameByDate = new Map<string, string>()

// Feiertage kommen (simuliert) vom Backend und werden nachträglich eingefügt.
function loadHolidays() {
  fetchHolidays('BE', highlightFrom, highlightTo).then(holidays => {
    sharedItems.add(
      holidays.map(h => ({
        id: `holiday-${h.date.getFullYear()}-${h.date.getMonth() + 1}-${h.date.getDate()}`,
        start: h.date,
        end: addDays(h.date, 1),
        type: 'background' as const,
        className: 'bg-holiday',
        content: '',
      }))
    )
    for (const h of holidays) {
      holidayNameByDate.set(`${h.date.getFullYear()}-${h.date.getMonth()}-${h.date.getDate()}`, h.name)
    }
  })
}
```

- [ ] **Step 4: `loadHolidays()` beim Mount aufrufen**

In `onMounted`, direkt vor dem Kommentar `// Linke Spaltenbreite angleichen …`:

```ts
// Feiertage vom (simulierten) Backend laden — Bänder erscheinen nachträglich.
loadHolidays()
```

- [ ] **Step 5: Band-CSS ergänzen**

Im `<style scoped>`-Block, direkt nach der Regel `:deep(.vis-item.vis-selected) { … }`:

```css
/* Wochenend-/Feiertags-Hintergrundbänder (beide Timelines).
   pointer-events: none → kein Konflikt mit Drag&Drop/elementFromPoint. */
:deep(.vis-item.vis-background.bg-weekend) {
  background: #eceef1;
  pointer-events: none;
}

:deep(.vis-item.vis-background.bg-holiday) {
  background: #ffe3e3;
  pointer-events: none;
  z-index: 1; /* Feiertag gewinnt über Wochenende */
}
```

- [ ] **Step 6: Typecheck + Build**

Run: `npm run build`
Expected: PASS (vue-tsc ohne Fehler).
Contingency: Falls vue-tsc die Übergabe der `DataView<TimelineItem>` an den `Timeline`-Konstruktor als Generics-Fehler meldet, exakt so casten: `import type { DataItemCollectionType } from 'vis-timeline/standalone'` ergänzen und im Konstruktor `frozenItems as unknown as DataItemCollectionType` bzw. `scrollItems as unknown as DataItemCollectionType` übergeben.

- [ ] **Step 7: Sichtprüfung im Dev-Server**

Run: `npm run dev`, Browser öffnen.
Expected: In beiden Timelines sind Sa/So als graue (`#eceef1`) Voll-Höhen-Bänder sichtbar; nach ~300 ms erscheinen Feiertagsbänder rosé (`#ffe3e3`), sofern ein Feiertag im Sichtfenster liegt (Default-Woche hat keinen — per Drag nach links pannen bis z.B. 3. Oktober). Drag&Drop von Items funktioniert weiterhin.

- [ ] **Step 8: Commit**

```bash
git add src/App.vue
git commit -m "feat: Wochenend- und Feiertagsbänder als Background-Items in beiden Timelines"
```

---

### Task 3: Achsen-Legende mit Feiertags-Tooltip (App.vue)

**Files:**
- Modify: `src/App.vue` (Script: Dekorations-Funktion, Event-Registrierung, Refresh in `loadHolidays`; Style: Achsen-CSS)

**Interfaces:**
- Consumes: `holidayNameByDate` aus Task 2; `frozenTimeline`, `frozenContainer` (bestehend).
- Produces: `decorateAxisLegend(): void`; CSS-Klassen `vis-weekend` / `vis-holiday` auf Achsen-Zellen.

- [ ] **Step 1: Dekorations-Funktion einfügen**

In `src/App.vue`, direkt nach der Funktion `loadHolidays()` (Ende von deren Block):

```ts
// --- Achsen-Legende (nur obere Timeline) ---
// Die Tages-Zellen der Achse dienen als Legende: Wochenenden grau, Feiertage
// rosé mit Tooltip (title = Feiertagsname). Zuordnung Zelle → Datum läuft
// positionsbasiert über das aktuelle Fenster (locale- und zoom-unabhängig).
// vis-timeline recycelt Zellen-DOM, daher werden Klassen/Titel immer erst
// zurückgesetzt und dann neu vergeben.
function decorateAxisLegend() {
  if (!frozenTimeline || !frozenContainer.value) return
  const axis = frozenContainer.value.querySelector<HTMLElement>(
    '.vis-panel.vis-top .vis-time-axis.vis-foreground'
  )
  if (!axis || axis.clientWidth === 0) return

  const win = frozenTimeline.getWindow()
  const msPerPx = (win.end.getTime() - win.start.getTime()) / axis.clientWidth
  const axisLeft = axis.getBoundingClientRect().left

  axis.querySelectorAll<HTMLElement>('.vis-text.vis-minor').forEach(cell => {
    cell.classList.remove('vis-weekend', 'vis-holiday')
    cell.removeAttribute('title')

    const rect = cell.getBoundingClientRect()
    const mid = rect.left - axisLeft + rect.width / 2
    const date = new Date(win.start.getTime() + mid * msPerPx)

    const holidayName = holidayNameByDate.get(
      `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
    )
    if (holidayName !== undefined) {
      cell.classList.add('vis-holiday')
      cell.title = holidayName
    } else if (date.getDay() === 0 || date.getDay() === 6) {
      cell.classList.add('vis-weekend')
    }
  })
}
```

- [ ] **Step 2: Refresh-Aufruf in `loadHolidays` ergänzen**

In `loadHolidays()`, im `.then(...)`-Block als letzte Zeile nach der `for`-Schleife:

```ts
    decorateAxisLegend()
```

- [ ] **Step 3: Dekoration nach jedem Repaint ausführen**

In `onMounted`, direkt nach `makeDraggable(frozenContainer.value, frozenTimeline)`:

```ts
// Achsen-Legende nach jedem Repaint neu anwenden (Pan/Zoom/Datenänderung)
frozenTimeline.on('changed', decorateAxisLegend)
```

- [ ] **Step 4: Achsen-CSS ergänzen**

Im `<style scoped>`-Block, direkt nach den Band-Regeln aus Task 2 (Reihenfolge: Feiertag nach Wochenende, damit Feiertag bei gleicher Spezifität gewinnt):

```css
/* Achsen-Legende (obere Timeline): Tages-Zellen einfärben */
:deep(.frozen-container .vis-time-axis .vis-text.vis-weekend) {
  background: #eceef1;
}

:deep(.frozen-container .vis-time-axis .vis-text.vis-holiday) {
  background: #ffe3e3;
  cursor: help;
}
```

- [ ] **Step 5: Typecheck + Build**

Run: `npm run build`
Expected: PASS (vue-tsc ohne Fehler).

- [ ] **Step 6: Sichtprüfung im Dev-Server**

Run: `npm run dev`, Browser öffnen.
Expected: Sa/So-Zellen der oberen Achse grau hinterlegt. Nach Pan zu einem Feiertag (z.B. 3. Oktober = Tag der Deutschen Einheit, fällt 2026 auf einen Samstag → Rosé gewinnt über Grau) zeigt die Achsen-Zelle Rosé und beim Hovern den Tooltip „Tag der Deutschen Einheit“. Über den Bändern im Content-Bereich erscheint **kein** Tooltip.

- [ ] **Step 7: Commit**

```bash
git add src/App.vue
git commit -m "feat: Achsen-Legende mit Wochenend-/Feiertagsfärbung und Feiertags-Tooltip"
```

---

### Task 4: End-Verifikation

**Files:**
- Keine Änderungen — reine Verifikation (Tests, Build, Browser).

**Interfaces:**
- Consumes: Gesamtergebnis aus Task 1–3.
- Produces: Verifikationsnachweis (Testlauf, Build, Screenshots).

- [ ] **Step 1: Unit-Tests**

Run: `npm test`
Expected: PASS — 8 Tests grün.

- [ ] **Step 2: Build/Typecheck**

Run: `npm run build`
Expected: PASS.

- [ ] **Step 3: Browser-Verifikation (Playwright oder manuell)**

Run: `npm run dev`, dann im Browser:
1. Default-Ansicht: graue Sa/So-Bänder in **beiden** Timelines, graue Sa/So-Achsenzellen oben.
2. Per Drag auf freier Fläche nach links pannen (Richtung Oktober 2026): Rosé-Band am 3.10. in beiden Timelines, Achsen-Zelle rosé, Tooltip „Tag der Deutschen Einheit“ beim Hovern (3.10.2026 ist ein Samstag → verifiziert „Feiertag gewinnt“).
3. Zoomen (Mausrad auf oberer Timeline): Bänder skalieren korrekt mit; bei sehr weitem Zoom (Monats-Skala) verschwinden die Achsen-Zellfarben (Zellen umfassen > 1 Tag), die Bänder bleiben — bekanntes, akzeptiertes Verhalten.
4. Drag&Drop einer Buchung zwischen den Timelines funktioniert unverändert; Rechtsklick-Modal funktioniert unverändert.

- [ ] **Step 4: Abschluss**

Falls alles grün: fertig melden. Falls nicht: superpowers:systematic-debugging.
