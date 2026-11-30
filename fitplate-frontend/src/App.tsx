import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { supabase } from './lib/api'
import Dashboard from './pages/Dashboard'
import Scanner from './pages/Scanner'
import History from './pages/History'
import Profile from './pages/Profile'
import Login from './pages/Login'

const nav: [string, string][] = [['/', 'Dashboard'], ['/scan', 'Food Scanner'], ['/history', 'Food History'], ['/profile', 'Profile']]

function Shell() {
  const { session, ready } = useAuth()
  if (!ready) return <div className="min-h-screen bg-bg" />
  return (
    <div className="min-h-screen bg-bg text-white md:flex">
      <aside className="hidden md:flex w-60 shrink-0 flex-col gap-1 bg-side border-r border-line p-5">
        <div className="text-xl font-bold mb-6">Fit<span className="text-brand">Plate</span> AI</div>
        {nav.map(([to, l]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `rounded-xl px-3 py-2 ${isActive ? 'bg-card text-brand' : 'text-mute hover:text-white'} ${to === '/scan' ? 'font-semibold' : ''}`}>{l}</NavLink>
        ))}
        <div className="mt-auto text-sm text-mute">
          {session ? (<><div className="truncate mb-2">{session.user.email}</div><button className="btn2 w-full" onClick={() => supabase.auth.signOut()}>Keluar</button></>)
            : (<><div className="mb-2">Mode tamu</div><NavLink to="/login" className="btn block text-center">Masuk / Daftar</NavLink></>)}
        </div>
      </aside>
      <main className="flex-1 p-4 md:p-8 pb-24 md:pb-8 max-w-5xl">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/scan" element={<Scanner />} />
          <Route path="/history" element={<History />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/login" element={<Login />} />
        </Routes>
      </main>
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-side border-t border-line flex justify-around py-2 text-xs">
        {nav.map(([to, l]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `px-2 py-1 rounded-lg ${to === '/scan' ? 'bg-brand text-black font-semibold' : isActive ? 'text-brand' : 'text-mute'}`}>{l.replace('Food ', '')}</NavLink>
        ))}
      </nav>
    </div>
  )
}

export default function App() {
  return <AuthProvider><BrowserRouter><Shell /></BrowserRouter></AuthProvider>
}
