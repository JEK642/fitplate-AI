import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, predict, type Food, type Nutri, type Portion, type PredictResult } from '../lib/api'
import { useAuth } from '../lib/auth'
import { addGuestLog } from '../lib/data'

export default function Scanner() {
  const { session } = useAuth()
  const [foods, setFoods] = useState<Food[]>([])
  const [q, setQ] = useState('')
  const [food, setFood] = useState<Food | null>(null)
  const [portions, setPortions] = useState<Portion[]>([])
  const [mode, setMode] = useState<'portion' | 'gram'>('portion')
  const [pid, setPid] = useState<number | null>(null)
  const [grams, setGrams] = useState('')
  const [res, setRes] = useState<Nutri | null>(null)
  const [img, setImg] = useState('')
  const [ai, setAi] = useState<PredictResult | null>(null)
  const [aiMsg, setAiMsg] = useState('')
  const [scanning, setScanning] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => { api<Food[]>('/foods').then(setFoods).catch(e => setErr(e.message)) }, [])

  const pick = async (f: Food) => {
    setFood(f); setRes(null); setPid(null); setErr('')
    try { setPortions(await api<Portion[]>(`/foods/${f.id}/portions`)) } catch (e) { setErr((e as Error).message) }
  }

  const onFile = async (file?: File) => {
    setAi(null); setAiMsg(''); setFood(null); setRes(null)
    if (!file) { setImg(''); return }
    setImg(URL.createObjectURL(file))
    setScanning(true)
    try { setAi(await predict(file)) }
    catch (e) { setAiMsg(`${(e as Error).message}. Pilih makanan secara manual.`) }
    setScanning(false)
  }

  const calc = async () => {
    if (!food) return
    setBusy(true); setErr('')
    try { setRes(await api<Nutri>(`/foods/${food.id}/nutrition?${mode === 'portion' ? 'portion_id=' + pid : 'grams=' + grams}`)) }
    catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }

  const save = async () => {
    if (!food || !res) return
    setBusy(true); setErr('')
    const portion_id = mode === 'portion' ? pid : null
    try {
      if (session) {
        await api('/food-logs', {
          method: 'POST', auth: true,
          body: {
            food_id: food.id,
            ...(portion_id ? { portion_id } : { grams: res.weight_grams }),
            // Tautkan ke tebakan AI (meski pengguna mengoreksi makanannya)
            ...(ai?.prediction_id ? { prediction_id: ai.prediction_id } : {}),
          },
        })
      } else {
        addGuestLog({ client_entry_id: crypto.randomUUID(), food_id: food.id, food: food.name, grams: res.weight_grams, portion_id, consumed_at: new Date().toISOString(), calories: res.calories, protein: res.protein, carbs: res.carbs, fat: res.fat })
      }
      setDone(true)
    } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }

  const reset = () => { setFood(null); setRes(null); setDone(false); setImg(''); setAi(null); setAiMsg(''); setGrams(''); setPid(null) }

  if (done) return (
    <div className="card text-center space-y-3 max-w-md mx-auto">
      <p className="text-4xl">✅</p><h2 className="text-xl font-bold">Tersimpan!</h2>
      <p className="text-mute text-sm">{session ? 'Dasbor dan riwayat sudah diperbarui.' : 'Tersimpan di browser ini (mode tamu).'}</p>
      <div className="flex gap-2 justify-center"><Link to="/" className="btn">Ke Dashboard</Link><button className="btn2" onClick={reset}>Catat lagi</button></div>
    </div>
  )

  const top = ai?.predictions[0]
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Food Scanner</h1>
      {err && <p className="text-red-400 text-sm">{err}</p>}

      <div className="card space-y-3">
        <h2 className="font-semibold">1. Foto makanan</h2>
        <input type="file" accept="image/*" capture="environment" className="text-sm text-mute" onChange={e => onFile(e.target.files?.[0])} />
        {img && <img src={img} alt="Pratinjau" className="h-40 rounded-xl object-cover" />}
        {scanning && <p className="text-sm text-mute">Mengenali makanan…</p>}
        {aiMsg && <p className="text-sm text-yellow-400">{aiMsg}</p>}
        {ai && (
          <div className="space-y-2">
            <p className="text-sm text-mute">Tebakan AI. Pilih yang sesuai:</p>
            <div className="flex flex-wrap gap-2">
              {ai.predictions.map(p => (
                <button key={p.food_id} onClick={() => pick({ id: p.food_id, name: p.food, category: '' })}
                  className={`rounded-xl px-3 py-2 text-sm border ${food?.id === p.food_id ? 'bg-brand text-black border-brand' : 'border-line'}`}>
                  {p.food} · {Math.round(p.confidence * 100)}%
                </button>
              ))}
            </div>
            {top && top.confidence < 0.5 && <p className="text-xs text-yellow-400">Model kurang yakin. Periksa pilihannya, atau cari manual di bawah.</p>}
            <p className="text-xs text-mute">Persen = tingkat keyakinan model dalam mengenali makanan, bukan akurasi nilai gizi.</p>
          </div>
        )}
        <p className="text-sm text-mute pt-1">{ai ? 'Bukan salah satunya? Cari manual:' : 'Atau pilih makanan secara manual:'}</p>
        <input className="input" placeholder="Cari makanan…" value={q} onChange={e => setQ(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          {foods.filter(f => f.name.toLowerCase().includes(q.toLowerCase())).map(f => (
            <button key={f.id} onClick={() => pick(f)} className={`rounded-full px-3 py-1 text-sm border ${food?.id === f.id ? 'bg-brand text-black border-brand' : 'border-line text-mute'}`}>{f.name}</button>
          ))}
        </div>
      </div>

      {food && (
        <div className="card space-y-3">
          <h2 className="font-semibold">2. Porsi — {food.name}</h2>
          <div className="flex gap-2">
            <button className={mode === 'portion' ? 'btn' : 'btn2'} onClick={() => { setMode('portion'); setRes(null) }}>Pilih porsi</button>
            <button className={mode === 'gram' ? 'btn' : 'btn2'} onClick={() => { setMode('gram'); setRes(null) }}>Gram manual</button>
          </div>
          {mode === 'portion' ? (
            <div className="flex flex-wrap gap-2">{portions.map(p => (
              <button key={p.id} onClick={() => { setPid(p.id); setRes(null) }} className={`rounded-xl px-3 py-2 text-sm border ${pid === p.id ? 'border-brand text-brand' : 'border-line text-mute'}`}>{p.portion_name} · {p.weight_grams} g</button>
            ))}</div>
          ) : <input className="input" type="number" min="1" placeholder="Berat (gram)" value={grams} onChange={e => { setGrams(e.target.value); setRes(null) }} />}
          <button className="btn" disabled={busy || (mode === 'portion' ? !pid : !(+grams > 0))} onClick={calc}>Hitung nutrisi</button>
        </div>
      )}

      {res && (
        <div className="card space-y-3">
          <h2 className="font-semibold">3. Hasil (estimasi)</h2>
          <p className="text-3xl font-bold">{Math.round(res.calories)} <span className="text-lg text-mute">kkal · {res.weight_grams} g</span></p>
          <p className="text-sm text-mute">Protein {res.protein} g · Karbohidrat {res.carbs} g · Lemak {res.fat} g</p>
          <button className="btn" disabled={busy} onClick={save}>Simpan catatan</button>
        </div>
      )}
    </div>
  )
}