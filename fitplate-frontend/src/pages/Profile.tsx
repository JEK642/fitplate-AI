import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'

type Target = { calories: number; protein: number; carbs: number; fat: number }
const acts = [['sedentary', 'Jarang olahraga'], ['light', 'Ringan (1-3x/minggu)'], ['moderate', 'Sedang (3-5x/minggu)'], ['active', 'Aktif (6-7x/minggu)'], ['very_active', 'Sangat aktif']]

export default function Profile() {
  const { session } = useAuth()
  const [f, setF] = useState({ age: '', gender: 'male', height_cm: '', weight_kg: '', activity_level: 'moderate', goal_type: 'fat_loss', target_weight_kg: '' })
  const [g0, setG0] = useState('')
  const [t, setT] = useState<Target | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: string, v: string) => setF(s => ({ ...s, [k]: v }))
  const gkey = (s: typeof f) => s.goal_type + '|' + s.target_weight_kg

  useEffect(() => {
    if (!session) return
    api<any>('/profile', { auth: true }).then(p => setF(s => ({ ...s, age: String(p.age ?? ''), gender: p.gender ?? 'male', height_cm: String(p.height_cm ?? ''), weight_kg: String(p.weight_kg ?? ''), activity_level: p.activity_level ?? 'moderate' }))).catch(() => {})
    api<any>('/fitness-goal', { auth: true }).then(g => { const tw = g.target_weight_kg ? String(g.target_weight_kg) : ''; setF(s => ({ ...s, goal_type: g.goal_type, target_weight_kg: tw })); setG0(g.goal_type + '|' + tw) }).catch(() => {})
  }, [session])

  if (!session) return <div className="card text-sm">Profil dan target harian memerlukan akun. <Link to="/login" className="text-brand">Masuk / Daftar</Link></div>

  const save = async () => {
    setBusy(true); setMsg('')
    try {
      await api('/profile', { method: 'PUT', auth: true, body: { age: +f.age, gender: f.gender, height_cm: +f.height_cm, weight_kg: +f.weight_kg, activity_level: f.activity_level } })
      if (gkey(f) !== g0) { await api('/fitness-goal', { method: 'PUT', auth: true, body: { goal_type: f.goal_type, ...(f.target_weight_kg ? { target_weight_kg: +f.target_weight_kg } : {}) } }); setG0(gkey(f)) }
      setT((await api<{ target: Target }>('/targets/auto', { method: 'POST', auth: true })).target)
      setMsg('Tersimpan. Target harian diperbarui.')
    } catch (e) { setMsg((e as Error).message) }
    setBusy(false)
  }

  const field = (k: keyof typeof f, label: string, type = 'number') => (
    <label className="text-sm text-mute block">{label}<input className="input mt-1" type={type} value={f[k]} onChange={e => set(k, e.target.value)} /></label>
  )

  return (
    <div className="space-y-5 max-w-xl">
      <h1 className="text-2xl font-bold">Profile</h1>
      <div className="card grid grid-cols-2 gap-4">
        {field('age', 'Usia (18-100)')}
        <label className="text-sm text-mute block">Gender<select className="input mt-1" value={f.gender} onChange={e => set('gender', e.target.value)}><option value="male">Pria</option><option value="female">Wanita</option><option value="other">Lainnya</option></select></label>
        {field('height_cm', 'Tinggi (cm)')}{field('weight_kg', 'Berat (kg)')}
        <label className="text-sm text-mute block col-span-2">Aktivitas<select className="input mt-1" value={f.activity_level} onChange={e => set('activity_level', e.target.value)}>{acts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="text-sm text-mute block">Tujuan<select className="input mt-1" value={f.goal_type} onChange={e => set('goal_type', e.target.value)}><option value="fat_loss">Fat Loss</option><option value="muscle_gain">Muscle Gain</option></select></label>
        {field('target_weight_kg', 'Target berat (kg, opsional)')}
        <button className="btn col-span-2" disabled={busy || !f.age || !f.height_cm || !f.weight_kg} onClick={save}>Simpan & hitung target</button>
        {msg && <p className="col-span-2 text-sm text-yellow-400">{msg}</p>}
      </div>
      {t && <div className="card"><h2 className="font-semibold mb-2">Target harian (estimasi)</h2><p className="text-sm text-mute">{t.calories} kkal · Protein {t.protein} g · Karbo {t.carbs} g · Lemak {t.fat} g</p></div>}
    </div>
  )
}
