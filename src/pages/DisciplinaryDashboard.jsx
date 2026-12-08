import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { pageFor, routeHref } from '../lib/router.js'
import Shell from '../components/Shell.jsx'
import ExtraClass from './disciplinary/ExtraClass.jsx'
import ApprovalDashboard from './disciplinary/ApprovalDashboard.jsx'
import '../discipline.css'

const DISCIPLINARY_NAV = [
  { id: 'extra-class', label: 'Extra class', href: routeHref('disciplinary/extra-class') },
  { id: 'approval', label: 'Approval Dashboard', href: routeHref('disciplinary/approval') },
]

const PAGE_META = {
  'extra-class': {
    title: 'Extra class',
    subtitle:
      'Students whose exit restriction the class teacher acknowledged, serving the extra class from 3:30 pm to 5:30 pm',
  },
  approval: {
    title: 'Approval Dashboard',
    subtitle:
      'Students marked Turned up · set a status, submit a unique ID, and reduce NC counts when needed',
  },
}

const todayIso = () => new Date().toLocaleDateString('en-CA')

export default function DisciplinaryDashboard({ session, route, onSignOut }) {
  const page = pageFor(route, 'disciplinary', 'extra-class')
  const meta = PAGE_META[page] || PAGE_META['extra-class']

  const [date, setDate] = useState(todayIso)
  const [version, setVersion] = useState(0)
  const [state, setState] = useState({ key: '', data: null })
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const key = `${date}:${version}`

  useEffect(() => {
    let alive = true
    api
      .disciplinaryExtraClass({ date })
      .then((payload) => {
        if (!alive) return
        setState({ key, data: payload })
        setError('')
      })
      .catch((err) => {
        if (alive) setError(err.message)
      })
    return () => {
      alive = false
    }
  }, [date, key])

  const refresh = (message) => {
    if (message) setNotice(message)
    setVersion((value) => value + 1)
  }

  // Resolves true when the change was saved, so the buttons can settle.
  const run = async (id, action, message) => {
    setBusy(id)
    setError('')
    setNotice('')
    try {
      await action()
      refresh(message)
      return true
    } catch (err) {
      setError(err.message)
      return false
    } finally {
      setBusy('')
    }
  }

  const loading = state.key !== key
  const data = loading ? null : state.data

  return (
    <Shell
      user={{ name: session.name || 'Disciplinary In-Charge', role: session.label || 'Disciplinary In-Charge' }}
      nav={DISCIPLINARY_NAV}
      activeNav={page}
      crumb="Disciplinary in-charge"
      title={meta.title}
      subtitle={`${date} · ${meta.subtitle}`}
      onSignOut={onSignOut}
    >
      <div className="dc-body">
        <section className="control-bar">
          <div className="control-row">
            <div className="date-field">
              <input
                className="date-input"
                type="date"
                value={date}
                max={todayIso()}
                aria-label={`${meta.title} date`}
                onChange={(event) => setDate(event.target.value || todayIso())}
              />
              <button
                type="button"
                className="ghost-button"
                onClick={() => setDate(todayIso())}
                disabled={date === todayIso()}
              >
                Today
              </button>
            </div>
          </div>
        </section>

        {error ? <div className="banner">{error}</div> : null}
        {notice ? (
          <p className="action-notice" role="status">
            {notice}
          </p>
        ) : null}

        {loading ? (
          <div className="page-loader" role="status">
            <span className="page-loader-spinner" aria-hidden="true" />
            <span>
              {page === 'approval' ? 'Loading the approval list…' : 'Loading the extra class list…'}
            </span>
          </div>
        ) : page === 'approval' ? (
          <ApprovalDashboard data={data} date={date} busy={busy} run={run} />
        ) : (
          <ExtraClass data={data} date={date} busy={busy} run={run} />
        )}
      </div>
    </Shell>
  )
}
