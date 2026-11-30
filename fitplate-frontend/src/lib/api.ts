import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)
const BASE = import.meta.env.VITE_API_URL
export const TZ = 'Asia/Jakarta'

export type Food = { id: number; name: string; category: string }
export type Portion = { id: number; portion_name: string; weight_grams: number }
export type Nutri = { food: string; weight_grams: number; calories: number; protein: number; carbs: number; fat: number }

export async function api<T>(path: string, o: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (o.auth) {
    const { data } = await supabase.auth.getSession()
    if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`
  }
  const r = await fetch(BASE + path, { method: o.method ?? 'GET', headers, body: o.body ? JSON.stringify(o.body) : undefined })
  if (!r.ok) {
    const e = await r.json().catch(() => ({}))
    throw new Error(typeof e.detail === 'string' ? e.detail : `Terjadi kesalahan (${r.status})`)
  }
  return r.json()
}

export type Prediction = { food_id: number; food: string; confidence: number }
export type PredictResult = { prediction_id: string | null; predictions: Prediction[]; model_version: string }

export async function predict(file: File): Promise<PredictResult> {
  const fd = new FormData()
  fd.append('file', file)
  const headers: Record<string, string> = {}
  const { data } = await supabase.auth.getSession()
  if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`
  // Content-Type tidak diatur manual: browser mengisinya untuk unggah file
  const r = await fetch(BASE + '/predict', { method: 'POST', headers, body: fd })
  if (!r.ok) {
    const e = await r.json().catch(() => ({}))
    throw new Error(typeof e.detail === 'string' ? e.detail : `Terjadi kesalahan (${r.status})`)
  }
  return r.json()
}
