import { useEffect, useState } from 'react'
import LoginPage from './pages/LoginPage.jsx'
import Dashboard from './pages/Dashboard.jsx'
import TeacherDashboard from './pages/TeacherDashboard.jsx'
import GateDashboard from './pages/GateDashboard.jsx'
import LeaderDashboard from './pages/LeaderDashboard.jsx'
import TransportDashboard from './pages/TransportDashboard.jsx'
import SuperAdminDashboard from './pages/SuperAdminDashboard.jsx'
import DisciplinaryDashboard from './pages/DisciplinaryDashboard.jsx'
import { api } from './lib/api.js'
import { navigate, useRoute } from './lib/router.js'
import './App.css'
import './shell.css'

const SESSION_KEY = 'dailycheck.session'

// The Gate / Security dashboard still exists, but its sign-in option is hidden
// for now, so an old saved session must not reopen it.
const HIDDEN_ROLES = ['gate']

// Where each role lands when the URL does not name one of its screens.
const HOME = {
  superadmin: 'superadmin/approvals',
  admin: 'admin/data-entry',
  teacher: 'teacher/overview',
  leader: 'leader/overview',
  transport: 'transport/routes',
  gate: 'gate/check',
  disciplinary: 'disciplinary/extra-class',
}

const readSession = () => {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(SESSION_KEY)) || null
    return saved && !HIDDEN_ROLES.includes(saved.role) ? saved : null
  } catch {
    return null
  }
}

// Keep the browser tab in step with the screen the user is on.
const TITLES = {
  superadmin: 'Transcend · Super Admin',
  admin: 'Transcend · Admin Portal',
  teacher: 'Transcend · Class Teacher',
  transport: 'Transcend · Transport',
  leader: 'Transcend · Class Leader',
  gate: 'Transcend · Gate & Security',
  disciplinary: 'Transcend · Disciplinary In-Charge',
}

export default function App() {
  const [session, setSession] = useState(readSession)
  const route = useRoute()

  const signOut = () => {
    api.setToken('')
    window.sessionStorage.clear()
    navigate('')
    setSession(null)
  }

  useEffect(() => {
    // Any 401 from the API (expired/revoked token) drops the session.
    const onUnauthorized = () => {
      window.sessionStorage.clear()
      setSession(null)
    }
    window.addEventListener('dailycheck:unauthorized', onUnauthorized)
    return () => window.removeEventListener('dailycheck:unauthorized', onUnauthorized)
  }, [])

  useEffect(() => {
    document.title = session ? TITLES[session.role] || 'Transcend · Daily Check' : 'Transcend · Daily Check — Sign In'
  }, [session])

  // Keep each role inside its own area of the app.
  useEffect(() => {
    if (!session) return
    const area = route.split('/')[0]
    if (area !== session.role) navigate(HOME[session.role] || '')
  }, [route, session])

  const signIn = ({ token, user }) => {
    api.setToken(token)
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(user))
    navigate(HOME[user.role] || '')
    setSession(user)
  }

  if (!session) {
    return <LoginPage onSignIn={signIn} />
  }

  if (session.role === 'superadmin') {
    return <SuperAdminDashboard session={session} route={route} onSignOut={signOut} />
  }

  if (session.role === 'teacher') {
    return <TeacherDashboard session={session} route={route} onSignOut={signOut} />
  }

  if (session.role === 'transport') {
    return <TransportDashboard session={session} route={route} onSignOut={signOut} />
  }

  if (session.role === 'leader') {
    return <LeaderDashboard session={session} route={route} onSignOut={signOut} />
  }

  if (session.role === 'gate') {
    return <GateDashboard session={session} route={route} onSignOut={signOut} />
  }

  if (session.role === 'disciplinary') {
    return <DisciplinaryDashboard session={session} route={route} onSignOut={signOut} />
  }

  return <Dashboard session={session} route={route} onSignOut={signOut} />
}
