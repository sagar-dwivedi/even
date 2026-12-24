// Trips opened on this device, newest first, so a lost link isn't a lost trip.
export type RecentTrip = { id: string; name: string }

export function recentTrips(): RecentTrip[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('trips') ?? '[]')
    return Array.isArray(saved) ? saved.filter((t) => t?.id && t?.name) : []
  } catch {
    return []
  }
}

export function rememberTrip({ id, name }: RecentTrip) {
  const others = recentTrips().filter((t) => t.id !== id)
  localStorage.setItem('trips', JSON.stringify([{ id, name }, ...others].slice(0, 5)))
}
