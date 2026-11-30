import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, TZ } from '../lib/api'
import { useAuth } from '../lib/auth'
import { dayKey, loadEntries, type Entry } from '../lib/data'

type M = { calories: number; protein: number; carbs: number; fat: number }
type Summary = { consumed: M; target: M | null; remaining: M | null }
const macros: [keyof M, string][] = [['protein', 'Protein'], ['carbs', 'Karbohidrat'], ['fat', 'Lemak']]
const tot = (r: Entry[], k: keyof M) => r.reduce((a, e) => a + e[k], 0)

function Bar({ v, t }: { v: number; t?: number }) {
  return <div className="h-2 rounded bg-line"><div className="h-2 rounded bg-brand" style={{ width: (t ? Math.min(100, v / t * 100) : 0) + '%' }} /></div>
}

export default function Dashboard() {
  const { session } = useAuth()
  const [sum, setSum] = useState<Summary | null>(null)
  const [rows, setRows] = useState<Entry[]>([])
  const [err, setErr] = useState('')

  useEffect(() => {
    (async () => {
      try {
        const today = (await loadEntries(!!session)).filter(e => dayKey(e.at) === dayKey(new Date()))
        setRows(today)
        if (session) setSum(await api<Summary>('/summary?tz=' + TZ, { auth: true }))
        else setSum({ consumed: { calories: tot(today, 'calories'), protein: tot(today, 'protein'), carbs: tot(today, 'carbs'), fat: tot(today, 'fat') }, target: null, remaining: null })
      } catch (e) { setErr((e as Error).message) }
    })()
  }, [session])

  const c = sum?.consumed.calories ?? 0
  const t = sum?.target?.calories
  const pct = t ? Math.min(100, c / t * 100) : 0
  const date = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ })

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div><h1 className="text-2xl font-bold">Halo! 👋</h1><p className="text-mute text-sm">{date}</p></div>
        <Link to="/scan" className="btn">+ Scan Food</Link>
      </div>
      {err && <p className="text-red-400 text-sm">{err}</p>}
      {!session && <div className="card text-sm text-mute">Mode tamu: data hanya tersimpan di browser ini. <Link to="/login" className="text-brand">Daftar</Link> untuk menyimpannya permanen dan mendapat target harian otomatis.</div>}
      <div className="card flex items-center gap-6">
        <svg viewBox="0 0 120 120" className="w-32 h-32 -rotate-90">
          <circle cx="60" cy="60" r="54" fill="none" stroke="#273449" strokeWidth="10" />
          <circle cx="60" cy="60" r="54" fill="none" stroke="#22C55E" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${pct * 3.393} 339.3`} />
        </svg>
        <div>
          <p className="text-mute text-sm">Kalori hari ini (estimasi)</p>
          <p className="text-3xl font-bold">{Math.round(c)}{t ? <span className="text-mute text-lg"> / {Math.round(t)} kkal</span> : ' kkal'}</p>
          <p className="text-sm text-mute">{sum?.remaining ? `Sisa ${Math.round(sum.remaining.calories)} kkal` : session ? <>Target belum diatur. <Link to="/profile" className="text-brand">Atur profil</Link></> : <><Link to="/login" className="text-brand">Daftar gratis</Link> untuk mendapat target harian otomatis.</>}</p>
        </div>
      </div>
      <div className="grid md:grid-cols-3 gap-4">
        {macros.map(([k, l]) => (
          <div key={k} className="card space-y-2">
            <p className="text-mute text-sm">{l}</p>
            <p className="text-xl font-bold">{Math.round(sum?.consumed[k] ?? 0)} g{sum?.target ? <span className="text-mute text-sm"> / {Math.round(sum.target[k])} g</span> : ''}</p>
            <Bar v={sum?.consumed[k] ?? 0} t={sum?.target?.[k]} />
          </div>
        ))}
      </div>
      <div className="card">
        <h2 className="font-semibold mb-3">Makanan hari ini</h2>
        {rows.length === 0 ? <p className="text-mute text-sm">Belum ada catatan hari ini.</p> : rows.map(r => (
          <div key={r.id} className="flex justify-between py-2 border-t border-line first:border-0 text-sm">
            <div><p>{r.name}</p><p className="text-mute">{Math.round(r.grams)} g · {new Date(r.at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: TZ })}</p></div>
            <div className="text-right"><p>{Math.round(r.calories)} kkal</p><p className="text-mute">P{Math.round(r.protein)} K{Math.round(r.carbs)} L{Math.round(r.fat)}</p></div>
          </div>
        ))}
      </div>
    </div>
  )
}
