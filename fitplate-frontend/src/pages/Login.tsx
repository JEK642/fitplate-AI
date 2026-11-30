import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/api'
import { migrateGuest } from '../lib/data'

export default function Login() {
  const nav = useNavigate()
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true); setMsg('')
    const { data, error } = mode === 'in' ? await supabase.auth.signInWithPassword({ email, password: pw }) : await supabase.auth.signUp({ email, password: pw })
    if (error) setMsg(error.message)
    else if (!data.session) setMsg('Akun dibuat. Cek email untuk verifikasi, lalu masuk.')
    else {
      try { await migrateGuest() } catch (e) { setMsg('Login berhasil, tetapi migrasi data tamu gagal: ' + (e as Error).message); setBusy(false); return }
      nav('/')
    }
    setBusy(false)
  }

  return (
    <div className="card max-w-sm mx-auto mt-10 space-y-3">
      <h1 className="text-xl font-bold">{mode === 'in' ? 'Masuk' : 'Daftar'}</h1>
      <input className="input" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} />
      <input className="input" type="password" placeholder="Password (min. 6 karakter)" value={pw} onChange={e => setPw(e.target.value)} />
      {msg && <p className="text-sm text-yellow-400">{msg}</p>}
      <button className="btn w-full" disabled={busy || !email || !pw} onClick={submit}>{mode === 'in' ? 'Masuk' : 'Daftar'}</button>
      <button className="text-sm text-mute w-full" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? 'Belum punya akun? Daftar' : 'Sudah punya akun? Masuk'}</button>
      <p className="text-xs text-mute">Catatan makan dari mode tamu akan dipindahkan ke akunmu secara otomatis.</p>
    </div>
  )
}
