<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { Timeline } from 'vis-timeline/standalone'
import type { TimelineOptions } from 'vis-timeline/standalone'
import { DataSet } from 'vis-data/standalone'
import { generateRooms, generateBookings } from './bookingData'
import type { Booking } from './bookingData'

const timelineContainer = ref<HTMLDivElement | null>(null)
const customScrollbarRef = ref<HTMLDivElement | null>(null)
const customScrollbarInnerRef = ref<HTMLDivElement | null>(null)

let timeline: Timeline | null = null
let scrollResizeObserver: ResizeObserver | null = null

const selectedBooking = ref<Booking | null>(null)
const modalVisible = ref(false)

const rooms = generateRooms(50)
const bookings = generateBookings(50)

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

onMounted(() => {
  if (!timelineContainer.value) return

  const groups = new DataSet(rooms)
  const items = new DataSet(
    bookings.map(b => ({
      id: b.id,
      group: b.group,
      content: b.content,
      start: b.start,
      end: b.end,
      title: b.guestName,
    }))
  )

  const { start, end } = getWeekBounds()

  const options: TimelineOptions = {
    start,
    end,
    stack: false,
    groupHeightMode: 'fixed',
    height: '100%',
    verticalScroll: true,
    orientation: { axis: 'top', item: 'top' },
    zoomMin: 1000 * 60 * 60 * 24,
    zoomMax: 1000 * 60 * 60 * 24 * 90,
    selectable: true,
    multiselect: false,
    locale: 'de',
  }

  timeline = new Timeline(timelineContainer.value, items, groups, options)

  // Eigenen rechten Scrollbar mit der internen vis-timeline-Scrollbar synchronisieren.
  // Die interne .vis-vertical-scroll ist die Gruppenleiste selbst (scrollbar container).
  const nativeSb = timelineContainer.value.querySelector<HTMLElement>('.vis-vertical-scroll')
  const nativeContent = nativeSb?.querySelector<HTMLElement>('.vis-content')

  if (nativeSb && nativeContent && customScrollbarRef.value && customScrollbarInnerRef.value) {
    const customSb = customScrollbarRef.value
    const customInner = customScrollbarInnerRef.value

    // Scrollbar unterhalb der Zeitachse starten
    const topOffset = parseInt(nativeSb.style.top) || 48
    customSb.style.top = `calc(1rem + ${topOffset}px)`

    // Inhaltshöhe via ResizeObserver synchron halten
    const syncHeight = () => {
      const h = `${nativeSb.scrollHeight}px`
      if (customInner.style.height !== h) customInner.style.height = h
    }
    syncHeight()
    scrollResizeObserver = new ResizeObserver(syncHeight)
    scrollResizeObserver.observe(nativeContent)

    // Loop-sicherer bidirektionaler Sync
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

    // Mausrad auf Inhaltsbereich → vertikales Scrollen
    const centerPanel = timelineContainer.value.querySelector<HTMLElement>('.vis-panel.vis-center')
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

  timeline.on('select', (props: { items: number[] }) => {
    const [id] = props.items
    if (id == null) {
      modalVisible.value = false
      selectedBooking.value = null
      return
    }
    const booking = bookings.find(b => b.id === id) ?? null
    selectedBooking.value = booking
    modalVisible.value = booking !== null
  })
})

onUnmounted(() => {
  scrollResizeObserver?.disconnect()
  timeline?.destroy()
})

function closeModal() {
  modalVisible.value = false
  selectedBooking.value = null
  timeline?.setSelection([])
}
</script>

<template>
  <div class="app">
    <header class="app-header">
      <h1>Zimmerbuchungen</h1>
      <p class="subtitle">50 Zimmer · Aktuelle Woche · Zoom &amp; Pan aktiv</p>
    </header>

    <div class="timeline-wrapper">
      <div ref="timelineContainer" class="timeline-container" />
      <!-- Eigener Scrollbar rechts -->
      <div ref="customScrollbarRef" class="custom-scrollbar">
        <div ref="customScrollbarInnerRef" class="custom-scrollbar-inner" />
      </div>
    </div>

    <Transition name="modal">
      <div v-if="modalVisible && selectedBooking" class="modal-overlay" @click.self="closeModal">
        <div class="modal">
          <button class="modal-close" @click="closeModal">✕</button>
          <h2>Buchungsdetails</h2>
          <dl>
            <dt>Zimmer</dt>
            <dd>{{ selectedBooking.roomNumber }}</dd>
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

.timeline-wrapper {
  flex: 1;
  overflow: hidden;
  padding: 1rem;
  position: relative;
}

.timeline-container {
  height: 100%;
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 2px 12px rgba(0,0,0,0.08);
  background: #fff;
}

/* Nativen Browser-Scrollbar der scrollbaren Panels verstecken */
:deep(.vis-vertical-scroll) {
  scrollbar-width: none;
}
:deep(.vis-vertical-scroll::-webkit-scrollbar) {
  display: none;
}

/* Eigener Scrollbar rechts */
.custom-scrollbar {
  position: absolute;
  right: 1rem;
  bottom: 1rem;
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
  background: rgba(0, 0, 0, 0.06);
  border-radius: 4px;
}

.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(0, 0, 0, 0.25);
  border-radius: 4px;
}

.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: rgba(0, 0, 0, 0.45);
}

.custom-scrollbar-inner {
  width: 1px;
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
}

:deep(.vis-item.vis-selected) {
  border-color: #e03131;
  background-color: #fa5252;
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
.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.2s ease;
}
.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}
.modal-enter-active .modal,
.modal-leave-active .modal {
  transition: transform 0.2s ease;
}
.modal-enter-from .modal,
.modal-leave-to .modal {
  transform: scale(0.95);
}
</style>
