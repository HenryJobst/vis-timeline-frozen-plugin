export interface Room {
  id: number
  content: string
}

export interface Booking {
  id: number
  group: number
  content: string
  start: Date
  end: Date
  guestName: string
  roomNumber: number
  nights: number
}

const GUEST_NAMES = [
  'Müller', 'Schmidt', 'Weber', 'Fischer', 'Meyer',
  'Wagner', 'Becker', 'Schulz', 'Hoffmann', 'Schäfer',
  'Koch', 'Richter', 'Bauer', 'Klein', 'Wolf',
  'Schröder', 'Neumann', 'Schwarz', 'Zimmermann', 'Braun',
]

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

export function generateRooms(count: number): Room[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    content: `Zimmer ${i + 1}`,
  }))
}

export function generateBookings(roomCount: number): Booking[] {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const rangeStart = addDays(today, -14)

  const bookings: Booking[] = []
  let idCounter = 1

  for (let room = 1; room <= roomCount; room++) {
    let cursor = new Date(rangeStart)

    while (cursor < addDays(today, 21)) {
      const gap = randomInt(0, 2)
      cursor = addDays(cursor, gap)

      const nights = randomInt(1, 5)
      const start = new Date(cursor)
      const end = addDays(cursor, nights)
      const guestName = GUEST_NAMES[randomInt(0, GUEST_NAMES.length - 1)]

      bookings.push({
        id: idCounter++,
        group: room,
        content: guestName,
        start,
        end,
        guestName,
        roomNumber: room,
        nights,
      })

      cursor = end
    }
  }

  return bookings
}
