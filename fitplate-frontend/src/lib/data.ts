import { api, TZ } from './api'

export type GuestLog = { client_entry_id: string; food_id: number; food: string; grams: number; portion_id: number | null; consumed_at: string; calories: number; protein: number; carbs: number; fat: number }
export type Entry = { id: string; food_id: number; portion_id: number | null; name: string; grams: number; calories: number; protein: number; carbs: number; fat: number; at: string }

const K = 'fp_guest_logs'
export const guestLogs = (): GuestLog[] => { try { return JSON.parse(localStorage.getItem(K) || '[]') } catch { return [] } }
const saveGuest = (l: GuestLog[]) => localStorage.setItem(K, JSON.stringify(l))
export const addGuestLog = (l: GuestLog) => saveGuest([l, ...guestLogs()])
export const deleteGuestLog = (id: string) => saveGuest(guestLogs().filter(l => l.client_entry_id !== id))
export const updateGuestLog = (id: string, p: Partial<GuestLog>) => saveGuest(guestLogs().map(l => l.client_entry_id === id ? { ...l, ...p } : l))
export const dayKey = (d: string | Date) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ })

export async function loadEntries(registered: boolean, day?: string): Promise<Entry[]> {
  if (!registered) {
    return guestLogs()
      .filter(l => !day || dayKey(l.consumed_at) === day)
      .map(l => ({ id: l.client_entry_id, food_id: l.food_id, portion_id: l.portion_id, name: l.food, grams: l.grams, calories: l.calories, protein: l.protein, carbs: l.carbs, fat: l.fat, at: l.consumed_at }))
  }
  const range = day ? `&from=${day}&to=${day}` : ''
  const rows = await api<any[]>(`/food-logs?limit=100&tz=${TZ}${range}`, { auth: true })
  return rows.map(r => ({ id: r.id, food_id: r.food_id, portion_id: r.portion_id, name: r.foods?.name ?? '-', grams: r.weight_grams, calories: r.calories_snapshot, protein: r.protein_snapshot, carbs: r.carbs_snapshot, fat: r.fat_snapshot, at: r.consumed_at }))
}

// Dipanggil setelah login/daftar. Local Storage hanya dihapus jika backend bilang aman.
export async function migrateGuest() {
  const logs = guestLogs()
  if (!logs.length) return null
  const r = await api<{ safe_to_clear_local_storage: boolean; logs_migrated: number }>('/migrate-guest', {
    method: 'POST', auth: true,
    body: { food_logs: logs.map(l => ({ client_entry_id: l.client_entry_id, food_id: l.food_id, grams: l.portion_id ? undefined : l.grams, portion_id: l.portion_id ?? undefined, consumed_at: l.consumed_at })) },
  })
  if (r.safe_to_clear_local_storage) localStorage.removeItem(K)
  return r
}