import { useEffect, useState } from 'react'
import { api, TZ, type Nutri, type Portion } from '../lib/api'
import { useAuth } from '../lib/auth'
import { deleteGuestLog, loadEntries, updateGuestLog, type Entry } from '../lib/data'

function EditModal({ e, registered, onClose, onSaved }: { e: Entry; registered: boolean; onClose: () => void; onSaved: () => void }) {
  const [portions, setPortions] = useState<Portion[]>([])
  const [mode, setMode] = useState<'portion' | 'gram'>(e.portion_id ? 'portion' : 'gram')
  const [pid, setPid] = useState<number | null>(e.portion_id)
  const [grams, setGrams] = useState(String(e.grams))
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { api<Portion[]>(`/foods/${e.food_id}/portions`).then(setPortions).catch(x => setErr(x.message)) }, [e.food_id])
  const ok = mode === 'portion' ? !!pid : +grams > 0

  const save = async () => {
    setBusy(true); setErr('')
    try {
      if (registered) {
        await api(`/food-logs/${e.id}`, { method: 'PUT', auth: true, body: mode === 'portion' ? { portion_id: pid } : { grams: +grams } })
      } else {
        const n = await api<Nutri>(`/foods/${e.food_id}/nutrition?${mode === 'portion' ? 'portion_id=' + pid : 'grams=' + grams}`)
        updateGuestLog(e.id, { grams: n.weight_grams, portion_id: mode === 'portion' ? pid : null, calories: n.calories, protein: n.protein, carbs: n.carbs, fat: n.fat })
      }
      onSaved()
    } catch (x) { setErr((x as Error).message) }
    setBusy(false)
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50" onClick={onClose}>
      <div className="card w-full max-w-md space-y-3" onClick={ev => ev.stopPropagation()}>
        <h2 className="font-semibold">Edit porsi — {e.name}</h2>
        <div className="flex gap-2">
          <button className={mode === 'portion' ? 'btn' : 'btn2'} onClick={() => setMode('portion')}>Pilih porsi</button>
          <button className={mode === 'gram' ? 'btn' : 'btn2'} onClick={() => setMode('gram')}>Gram manual</button>
        </div>
        {mode === 'portion' ? (
          <div className="flex flex-wrap gap-2">{portions.map(p => (
            <button key={p.id} onClick={() => setPid(p.id)} className={`rounded-xl px-3 py-2 text-sm border ${pid === p.id ? 'border-brand text-brand' : 'border-line text-mute'}`}>{p.portion_name} · {p.weight_grams} g</button>
          ))}</div>
        ) : <input className="input" type="number" min="1" value={grams} onChange={ev => setGrams(ev.target.value)} />}
        {err && <p className="text-red-400 text-sm">{err}</p>}
        <div className="flex gap-2 justify-end"><button className="btn2" onClick={onClose}>Batal</button><button className="btn" disabled={busy || !ok} onClick={save}>Simpan</button></div>
      </div>
    </div>
  )
}

export default function History() {
  const { session } = useAuth()
  const [rows, setRows] = useState<Entry[]>([])
  const [q, setQ] = useState('')
  const [day, setDay] = useState('')
  const [err, setErr] = useState('')
  const [edit, setEdit] = useState<Entry | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => { loadEntries(!!session, day || undefined).then(setRows).catch(x => setErr(x.message)) }, [session, day, tick])
  const shown = rows.filter(r => r.name.toLowerCase().includes(q.toLowerCase()))

  const del = async (r: Entry) => {
    if (!window.confirm(`Hapus "${r.name}" dari riwayat?`)) return
    try {
      if (session) await api(`/food-logs/${r.id}`, { method: 'DELETE', auth: true })
      else deleteGuestLog(r.id)
      setTick(t => t + 1)
    } catch (x) { setErr((x as Error).message) }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Food History</h1>
      {err && <p className="text-red-400 text-sm">{err}</p>}
      <div className="flex gap-2">
        <input className="input" placeholder="Cari makanan…" value={q} onChange={e => setQ(e.target.value)} />
        <input className="input max-w-44" type="date" value={day} onChange={e => setDay(e.target.value)} />
        {day && <button className="btn2" onClick={() => setDay('')}>Semua</button>}
      </div>
      <p className="text-xs text-mute">Menampilkan hingga 100 catatan terbaru. Filter tanggal dilakukan di server.</p>
      <div className="card">
        {shown.length === 0 ? <p className="text-mute text-sm">Belum ada catatan.</p> : shown.map(r => (
          <div key={r.id} className="flex justify-between items-center py-3 border-t border-line first:border-0 text-sm">
            <div><p>{r.name}</p><p className="text-mute">{Math.round(r.grams)} g · {new Date(r.at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ })}</p></div>
            <div className="text-right"><p>{Math.round(r.calories)} kkal</p><p className="text-mute">P{Math.round(r.protein)} K{Math.round(r.carbs)} L{Math.round(r.fat)}</p>
              <div className="flex gap-3 justify-end mt-1"><button className="text-xs text-brand" onClick={() => setEdit(r)}>Edit</button><button className="text-xs text-red-400" onClick={() => del(r)}>Hapus</button></div></div>
          </div>
        ))}
      </div>
      {edit && <EditModal e={edit} registered={!!session} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); setTick(t => t + 1) }} />}
    </div>
  )
}