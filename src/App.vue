<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { Timeline } from 'vis-timeline/standalone'
import type { TimelineOptions } from 'vis-timeline/standalone'
import { DataSet, DataView } from 'vis-data/standalone'
import { generateRooms, generateBookings, UNASSIGNED_GROUP } from './bookingData'
import type { Booking } from './bookingData'
import { fetchHolidays, weekendRanges, addDays } from './holidays'

// --- DOM-Refs ---
const frozenContainer = ref<HTMLDivElement | null>(null)
const scrollContainer = ref<HTMLDivElement | null>(null)
const customScrollbarRef = ref<HTMLDivElement | null>(null)
const customScrollbarInnerRef = ref<HTMLDivElement | null>(null)

// --- Timeline-Instanzen ---
let frozenTimeline: Timeline | null = null
let scrollTimeline: Timeline | null = null
let scrollResizeObserver: ResizeObserver | null = null

// --- Modal ---
const selectedBooking = ref<Booking | null>(null)
const modalVisible = ref(false)

// --- Drag-State ---
const dragOverTarget = ref<'frozen' | 'scroll' | null>(null)

// --- Daten ---
const rooms = generateRooms(49)
const bookings = generateBookings(49)

// Gemeinsames DataSet — Mutationen laufen immer hier durch.
// Jede Timeline bekommt eine gefilterte DataView, damit Items mit
// unbekannter Gruppe nicht fälschlicherweise in der anderen Timeline auftauchen.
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

const frozenGroups = new DataSet([
  { id: UNASSIGNED_GROUP, content: 'ohne Zimmer' },
])

const scrollGroups = new DataSet(rooms)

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
    decorateAxisLegend()
  })
}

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

  const DAY_MS = 24 * 60 * 60 * 1000

  axis.querySelectorAll<HTMLElement>('.vis-text.vis-minor').forEach(cell => {
    cell.classList.remove('vis-weekend', 'vis-holiday')
    cell.removeAttribute('title')

    const rect = cell.getBoundingClientRect()
    const tLeft = win.start.getTime() + (rect.left - axisLeft) * msPerPx
    const tRight = tLeft + rect.width * msPerPx

    // Zellen breiter als 3 Tage (Wochen-/Monatsskala) nicht einfärben —
    // eine Teilfärbung wäre dort irreführend.
    if (tRight - tLeft > 3 * DAY_MS) return

    // Feiertag gewinnt: alle von der Zelle abgedeckten Tage scannen
    // (bei groben Skalen deckt eine Zelle mehrere Tage ab).
    const eps = (tRight - tLeft) * 0.05
    let holidayName: string | undefined
    const day = new Date(tLeft + eps)
    day.setHours(12, 0, 0, 0) // Tagesmitte gegen Rundungs-/DST-Kanten
    while (day.getTime() < tRight - eps && holidayName === undefined) {
      holidayName = holidayNameByDate.get(
        `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`
      )
      day.setDate(day.getDate() + 1)
    }

    if (holidayName !== undefined) {
      cell.classList.add('vis-holiday')
      cell.title = holidayName
      return
    }

    const mid = new Date((tLeft + tRight) / 2)
    if (mid.getDay() === 0 || mid.getDay() === 6) {
      cell.classList.add('vis-weekend')
    }
  })
}

// --- Hilfsfunktionen ---
function getWeekBounds(): { start: Date; end: Date } {
  const now = new Date()
  const day = now.getDay()
  const monday = new Date(now)
  monday.setDate(now.getDate() - ((day + 6) % 7))
  monday.setHours(0, 0, 0, 0)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 7)
  return { start: monday, end: sunday }
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('de-DE', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

function sharedOptions(start: Date, end: Date): TimelineOptions {
  return {
    start,
    end,
    orientation: { axis: 'top', item: 'top' },
    zoomMin: 1000 * 60 * 60 * 24,
    zoomMax: 1000 * 60 * 60 * 24 * 90,
    selectable: true,
    multiselect: false,
    locale: 'de',
  }
}

// --- Drag & Drop (custom mousedown/mousemove/mouseup — kein HTML5 DnD) ---
// HTML5 DnD kollidiert mit Hammer.js in vis-timeline. Stattdessen eigene
// Maus-Drag-Logik mit capture:true, damit wir vor Hammer.js abfangen.

interface DragState {
  itemId: number
  origGroup: number
  itemEl: HTMLElement
  ghost: HTMLDivElement
  startX: number
  startY: number
  active: boolean
  hoveredGroup: number | null   // Zielgruppe, laufend während Bewegung aktualisiert
}

function makeDraggable(container: HTMLDivElement, _tl: Timeline) {
  // vis-timeline setzt ein internes JS-Property "vis-item" direkt auf den DOM-Knoten.
  // Wir lesen es direkt aus — das ist zuverlässiger als getEventProperties.
  function visItemFromTarget(target: EventTarget | null): { id: number; data: { group: number } } | null {
    let el = target as HTMLElement | null
    while (el) {
      if (Object.prototype.hasOwnProperty.call(el, 'vis-item')) {
        return (el as unknown as Record<string, unknown>)['vis-item'] as { id: number; data: { group: number } }
      }
      el = el.parentElement
    }
    return null
  }

  // vis-group-Property analog für Zielgruppe beim Drop
  function visGroupFromPoint(x: number, y: number): number | null {
    const el = document.elementFromPoint(x, y)
    if (!el) return null
    let cur: HTMLElement | null = el as HTMLElement
    while (cur) {
      if (Object.prototype.hasOwnProperty.call(cur, 'vis-group')) {
        const g = (cur as unknown as Record<string, unknown>)['vis-group'] as { groupId: number }
        return g?.groupId ?? null
      }
      cur = cur.parentElement
    }
    return null
  }

  container.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.button !== 0) return

    const visItem = visItemFromTarget(e.target)
    if (!visItem) return

    const id = visItem.id
    const origGroup = visItem.data?.group ?? (sharedItems.get(id) as { group: number } | null)?.group
    if (origGroup == null) return

    const itemEl = (e.target as HTMLElement).closest('.vis-item') as HTMLElement | null
    if (!itemEl) return

    // Verhindert vis-timeline-Panning/Select beim Drag
    e.stopPropagation()
    e.preventDefault()

    const state: DragState = {
      itemId: id,
      origGroup,
      itemEl,
      ghost: document.createElement('div'),
      startX: e.clientX,
      startY: e.clientY,
      active: false,
      hoveredGroup: null,
    }

    const onMove = (me: PointerEvent) => {
      const dx = me.clientX - state.startX
      const dy = me.clientY - state.startY

      if (!state.active && Math.sqrt(dx * dx + dy * dy) > 6) {
        state.active = true
        state.itemEl.style.opacity = '0.35'
        document.body.classList.add('dragging')

        const content = state.itemEl.querySelector('.vis-item-content')?.textContent?.trim() ?? ''
        state.ghost.className = 'drag-ghost'
        state.ghost.textContent = content
        document.body.appendChild(state.ghost)

        modalVisible.value = false
        selectedBooking.value = null
      }

      if (!state.active) return

      state.ghost.style.left = `${me.clientX + 14}px`
      state.ghost.style.top = `${me.clientY - 14}px`

      // Ghost kurz ausblenden damit elementFromPoint ihn ignoriert
      state.ghost.style.visibility = 'hidden'
      const under = document.elementFromPoint(me.clientX, me.clientY)
      state.ghost.style.visibility = ''

      if (under?.closest('.frozen-row')) {
        dragOverTarget.value = 'frozen'
        state.hoveredGroup = null
      } else if (under?.closest('.scroll-container-wrapper')) {
        dragOverTarget.value = 'scroll'
        // Zielgruppe direkt aus vis-group JS-Property lesen
        const ghost = state.ghost
        ghost.style.visibility = 'hidden'
        state.hoveredGroup = visGroupFromPoint(me.clientX, me.clientY)
        ghost.style.visibility = ''
      } else {
        dragOverTarget.value = null
        state.hoveredGroup = null
      }
    }

    const onUp = (_me: PointerEvent) => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)

      if (!state.active) return

      state.itemEl.style.opacity = ''
      document.body.classList.remove('dragging')
      document.body.removeChild(state.ghost)

      const target = dragOverTarget.value
      dragOverTarget.value = null

      if (target === 'frozen' && state.origGroup !== UNASSIGNED_GROUP) {
        sharedItems.update({ id: state.itemId, group: UNASSIGNED_GROUP, className: 'item-unassigned' })
      } else if (target === 'scroll' && state.hoveredGroup != null) {
        sharedItems.update({ id: state.itemId, group: state.hoveredGroup, className: '' })
      }
    }

    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
  }, { capture: true })
}

// --- Rechtsklick öffnet Details-Modal ---
function bindContextMenu(container: HTMLDivElement, tl: Timeline) {
  container.addEventListener('contextmenu', (e: MouseEvent) => {
    e.preventDefault()
    const props = tl.getEventProperties(e)
    const id = props.item as number | null
    if (id == null) return
    const raw = bookings.find(b => b.id === id) ?? null
    if (!raw) return
    selectedBooking.value = raw
    modalVisible.value = true
  })
}

function closeModal() {
  modalVisible.value = false
  selectedBooking.value = null
}

// --- Lifecycle ---
onMounted(() => {
  if (!frozenContainer.value || !scrollContainer.value) return

  const { start, end } = getWeekBounds()
  const base = sharedOptions(start, end)

  // Frozen Timeline ("ohne Zimmer") — trägt die gemeinsame Zeitachse.
  // stack: true + groupHeightMode: 'auto' → Zeile wächst bei zeitgleichen Buchungen.
  // maxHeight: 70vh + verticalScroll → intern scrollbar wenn zu groß.
  frozenTimeline = new Timeline(
    frozenContainer.value,
    frozenItems,
    frozenGroups,
    {
      ...base,
      stack: true,
      groupHeightMode: 'auto',
      maxHeight: '30vh',
      verticalScroll: true,
      showCurrentTime: true,
    }
  )
  bindContextMenu(frozenContainer.value, frozenTimeline)
  makeDraggable(frozenContainer.value, frozenTimeline)

  // Achsen-Legende nach jedem Repaint neu anwenden (Pan/Zoom/Datenänderung)
  frozenTimeline.on('changed', decorateAxisLegend)

  // Scroll Timeline (Zimmer 1–49) — keine eigene Zeitachse, feste Zeilenhöhe.
  scrollTimeline = new Timeline(
    scrollContainer.value,
    scrollItems,
    scrollGroups,
    {
      ...base,
      stack: false,
      groupHeightMode: 'fixed',
      height: '100%',
      verticalScroll: true,
      showCurrentTime: true,
      showMajorLabels: false,
      showMinorLabels: false,
    }
  )
  bindContextMenu(scrollContainer.value, scrollTimeline)
  makeDraggable(scrollContainer.value, scrollTimeline)

  // Zoom/Pan synchron halten
  let syncing = false
  frozenTimeline.on('rangechange', (props) => {
    if (syncing) return
    syncing = true
    scrollTimeline?.setWindow(props.start, props.end, { animation: false })
    syncing = false
  })
  scrollTimeline.on('rangechange', (props) => {
    if (syncing) return
    syncing = true
    frozenTimeline?.setWindow(props.start, props.end, { animation: false })
    syncing = false
  })

  // Custom Scrollbar rechts für die Scroll-Timeline
  const nativeSb = scrollContainer.value.querySelector<HTMLElement>('.vis-vertical-scroll')
  const nativeContent = nativeSb?.querySelector<HTMLElement>('.vis-content')

  if (nativeSb && nativeContent && customScrollbarRef.value && customScrollbarInnerRef.value) {
    const customSb = customScrollbarRef.value
    const customInner = customScrollbarInnerRef.value

    // Scroll-Timeline hat keine Zeitachse → Scrollbar startet bei 0
    customSb.style.top = '0px'

    const syncHeight = () => {
      const h = `${nativeSb.scrollHeight}px`
      if (customInner.style.height !== h) customInner.style.height = h
    }
    syncHeight()
    scrollResizeObserver = new ResizeObserver(syncHeight)
    scrollResizeObserver.observe(nativeContent)

    let lastScrolledBy: 'custom' | 'native' | null = null

    customSb.addEventListener('scroll', () => {
      if (lastScrolledBy === 'native') { lastScrolledBy = null; return }
      lastScrolledBy = 'custom'
      nativeSb.scrollTop = customSb.scrollTop
    })
    nativeSb.addEventListener('scroll', () => {
      if (lastScrolledBy === 'custom') { lastScrolledBy = null; return }
      lastScrolledBy = 'native'
      customSb.scrollTop = nativeSb.scrollTop
    })

    // Mausrad auf Inhaltsbereich der Scroll-Timeline
    const centerPanel = scrollContainer.value.querySelector<HTMLElement>('.vis-panel.vis-center')
    if (centerPanel) {
      centerPanel.addEventListener('wheel', (e: WheelEvent) => {
        if (!e.ctrlKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          nativeSb.scrollTop += e.deltaY
          e.preventDefault()
          e.stopPropagation()
        }
      }, { passive: false, capture: true })
    }
  }

  // Feiertage vom (simulierten) Backend laden — Bänder erscheinen nachträglich.
  loadHolidays()

  // Linke Spaltenbreite angleichen — einmalig nach dem ersten Render.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      syncColumnWidths()
    })
  })

  // Erneut angleichen wenn die frozen Row ihre Höhe ändert (Stacking).
  if (frozenContainer.value) {
    const frozenHeightObserver = new ResizeObserver(() => syncColumnWidths())
    frozenHeightObserver.observe(frozenContainer.value)
    // In onUnmounted wird dieser Observer nicht explizit getrennt,
    // da frozenContainer beim Unmount verschwindet.
  }
})

function syncColumnWidths() {
  if (!frozenContainer.value || !scrollContainer.value) return
  const frozenLeft = frozenContainer.value.querySelector<HTMLElement>('.vis-panel.vis-left')
  const scrollLeft = scrollContainer.value.querySelector<HTMLElement>('.vis-panel.vis-left')
  if (!frozenLeft || !scrollLeft) return

  // Aktuelle Breiten messen und Maximum erzwingen
  frozenLeft.style.minWidth = ''
  scrollLeft.style.minWidth = ''
  const maxWidth = Math.max(frozenLeft.offsetWidth, scrollLeft.offsetWidth)
  frozenLeft.style.minWidth = `${maxWidth}px`
  scrollLeft.style.minWidth = `${maxWidth}px`

  // vis-timeline neu layouten lassen
  frozenTimeline?.redraw()
  scrollTimeline?.redraw()
}

onUnmounted(() => {
  scrollResizeObserver?.disconnect()
  frozenTimeline?.destroy()
  scrollTimeline?.destroy()
})
</script>

<template>
  <div class="app">
    <header class="app-header">
      <h1>Zimmerbuchungen</h1>
      <p class="subtitle">49 Zimmer · D&amp;D zum Zuweisen · Rechtsklick für Details · Zoom &amp; Pan aktiv</p>
    </header>

    <div class="main-layout">
      <!-- Fixierte "ohne Zimmer"-Zeile -->
      <div class="frozen-row" :class="{ 'drop-target': dragOverTarget === 'frozen' }">
        <div ref="frozenContainer" class="frozen-container" />
      </div>

      <!-- Scrollbare Zimmer-Zeilen + eigener Scrollbar -->
      <div class="scroll-area">
        <div class="scroll-container-wrapper" :class="{ 'drop-target': dragOverTarget === 'scroll' }">
          <div ref="scrollContainer" class="scroll-container" />
        </div>
        <div ref="customScrollbarRef" class="custom-scrollbar">
          <div ref="customScrollbarInnerRef" class="custom-scrollbar-inner" />
        </div>
      </div>
    </div>

    <!-- Details-Modal -->
    <Transition name="modal">
      <div v-if="modalVisible && selectedBooking" class="modal-overlay" @click.self="closeModal">
        <div class="modal">
          <button class="modal-close" @click="closeModal">✕</button>
          <h2>Buchungsdetails</h2>
          <dl>
            <dt>Zimmer</dt>
            <dd>{{ selectedBooking.roomNumber ?? 'ohne Zimmer' }}</dd>
            <dt>Gast</dt>
            <dd>{{ selectedBooking.guestName }}</dd>
            <dt>Anreise</dt>
            <dd>{{ formatDate(selectedBooking.start) }}</dd>
            <dt>Abreise</dt>
            <dd>{{ formatDate(selectedBooking.end) }}</dd>
            <dt>Nächte</dt>
            <dd>{{ selectedBooking.nights }}</dd>
          </dl>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style>
*, *::before, *::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

html, body, #app {
  height: 100%;
  font-family: system-ui, -apple-system, sans-serif;
  background: #f5f7fa;
  color: #1a1a2e;
}

body.dragging,
body.dragging * {
  cursor: grabbing !important;
  user-select: none !important;
}

.drag-ghost {
  position: fixed;
  pointer-events: none;
  background: #4c6ef5;
  color: #fff;
  padding: 3px 10px;
  border-radius: 4px;
  font-size: 0.75rem;
  font-weight: 600;
  z-index: 9999;
  box-shadow: 0 4px 16px rgba(0,0,0,0.3);
  white-space: nowrap;
  transform: rotate(2deg);
}
</style>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.app-header {
  padding: 1rem 1.5rem;
  background: #1a1a2e;
  color: #fff;
  flex-shrink: 0;
}

.app-header h1 {
  font-size: 1.4rem;
  font-weight: 600;
}

.subtitle {
  font-size: 0.85rem;
  opacity: 0.65;
  margin-top: 0.2rem;
}

/* Haupt-Layout: frozen oben, scroll darunter */
.main-layout {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 1rem;
  gap: 0;
}

/* Fixierte "ohne Zimmer"-Zeile */
.frozen-row {
  flex-shrink: 0;
  border-radius: 8px 8px 0 0;
  border-bottom: 2px solid rgba(0,0,0,0.10);
  background: #fff;
  z-index: 10;
  position: relative;
  transition: background 0.15s;
}

.frozen-row.drop-target {
  background: #fff3e0;
  outline: 2px dashed #e67700;
}

.frozen-container {
  /* vis-timeline bestimmt die Höhe selbst (Achse + 1 Gruppe) */
}

/* Scrollbare Zone — z-index höher als frozen-row, damit kein Schatten-Überlauf */
.scroll-area {
  flex: 1;
  display: flex;
  overflow: hidden;
  position: relative;
  z-index: 11;
  position: relative;
}

.scroll-container-wrapper {
  flex: 1;
  overflow: hidden;
  border-radius: 0 0 8px 8px;
  box-shadow: 0 2px 12px rgba(0,0,0,0.06);
  background: #fff;
  transition: background 0.15s;
}

.scroll-container-wrapper.drop-target {
  background: #eef2ff;
  outline: 2px dashed #4c6ef5;
}

.scroll-container {
  height: 100%;
}

/* Nativen Browser-Scrollbar der scrollbaren Panels ausblenden */
:deep(.vis-vertical-scroll) {
  scrollbar-width: none;
}
:deep(.vis-vertical-scroll::-webkit-scrollbar) {
  display: none;
}

/* Zeitachse der Scroll-Timeline ausblenden (gemeinsame Achse kommt von frozen) */
:deep(.scroll-container .vis-panel.vis-top),
:deep(.scroll-container .vis-panel.vis-bottom) {
  display: none !important;
}

/* vis-timeline overrides */
:deep(.vis-timeline) {
  border: none;
}

:deep(.vis-label) {
  font-size: 0.8rem;
  font-weight: 500;
  color: #444;
}

:deep(.vis-item) {
  border-radius: 4px;
  font-size: 0.75rem;
  font-weight: 500;
  border-color: #3b5bdb;
  background-color: #4c6ef5;
  color: #fff;
  cursor: grab;
  user-select: none;
}

:deep(.vis-item.item-unassigned) {
  border-color: #e67700;
  background-color: #fd7e14;
}

:deep(.vis-item.vis-selected) {
  border-color: #e03131;
  background-color: #fa5252;
}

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

/* Achsen-Legende (obere Timeline): Tages-Zellen einfärben */
:deep(.frozen-container .vis-time-axis .vis-text.vis-weekend) {
  background: #eceef1;
}

:deep(.frozen-container .vis-time-axis .vis-text.vis-holiday) {
  background: #ffe3e3;
  cursor: help;
}

/* "ohne Zimmer"-Label fett hervorheben */
:deep(.frozen-container .vis-label) {
  font-weight: 700;
  color: #e67700;
}

/* Eigener Scrollbar rechts */
.custom-scrollbar {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 8px;
  overflow-y: scroll;
  overflow-x: hidden;
  border-radius: 4px;
  background: transparent;
  z-index: 10;
}

.custom-scrollbar::-webkit-scrollbar {
  width: 8px;
}

.custom-scrollbar::-webkit-scrollbar-track {
  background: rgba(0,0,0,0.06);
  border-radius: 4px;
}

.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(0,0,0,0.25);
  border-radius: 4px;
}

.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: rgba(0,0,0,0.45);
}

.custom-scrollbar-inner {
  width: 1px;
}

/* Modal */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.modal {
  background: #fff;
  border-radius: 12px;
  padding: 2rem;
  min-width: 280px;
  max-width: 380px;
  position: relative;
  box-shadow: 0 20px 60px rgba(0,0,0,0.25);
}

.modal h2 {
  font-size: 1.1rem;
  font-weight: 600;
  margin-bottom: 1.2rem;
  color: #1a1a2e;
}

.modal-close {
  position: absolute;
  top: 1rem;
  right: 1rem;
  border: none;
  background: none;
  cursor: pointer;
  font-size: 1rem;
  color: #888;
  line-height: 1;
}

.modal-close:hover {
  color: #333;
}

dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.5rem 1rem;
}

dt {
  font-size: 0.8rem;
  color: #888;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  align-self: center;
}

dd {
  font-size: 0.95rem;
  font-weight: 600;
  color: #1a1a2e;
}

/* Transition */
.modal-enter-active, .modal-leave-active { transition: opacity 0.2s ease; }
.modal-enter-from, .modal-leave-to { opacity: 0; }
.modal-enter-active .modal, .modal-leave-active .modal { transition: transform 0.2s ease; }
.modal-enter-from .modal, .modal-leave-to .modal { transform: scale(0.95); }
</style>
