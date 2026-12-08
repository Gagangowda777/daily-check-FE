import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api.js'
import './adminleader-messages.css'

const todayIso = () => new Date().toLocaleDateString('en-CA')
const labelOf = (grade, section) => `${grade === 'PU1' ? '11' : '12'}${section}`

const classKey = (row) => `${row.grade}:${row.section}`

export default function AdminLeaderMessages({ kind, selectedSections = [] }) {
  const [state, setState] = useState({ key: '', messages: [] })
  const [selectedId, setSelectedId] = useState('')
  const [compose, setCompose] = useState(false)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const key = `${kind}:${version}`
  const label = kind === 'update' ? 'Update' : 'Authorized exit'

  useEffect(() => {
    let alive = true
    const load = () =>
      api
        .sentMessages({ type: kind, limit: 100 })
        .then((payload) => {
          if (!alive) return
          setState({ key, messages: payload.messages || [] })
          setError('')
        })
        .catch((err) => {
          if (alive) setError(err.message)
        })

    load()
    const timer = window.setInterval(load, 15000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [key, kind])

  const messages = state.messages
  const active = messages.find((item) => item.id === selectedId) || messages[0] || null
  const recipients = useMemo(() => {
    const rows = active?.recipients || []
    return selectedSections.length
      ? rows.filter((row) => selectedSections.includes(classKey(row)))
      : rows
  }, [active, selectedSections])
  const loading = state.key !== key
  const viewed = recipients.filter((row) => row.seenAt || row.readAt).length
  const acknowledged = recipients.filter((row) => row.acknowledgedAt).length

  return (
    <section className="alm-wrap">
      <header className="alm-header">
        <div>
          <h2>{kind === 'update' ? 'Updates to class leaders' : 'Authorized exits'}</h2>
          <p>
            {kind === 'update'
              ? 'One-way messages to class leaders. A message shows Viewed after it is opened.'
              : 'Send a selected student list to class leaders and track their acknowledgement.'}
          </p>
        </div>
        <button type="button" className="alm-compose" onClick={() => setCompose(true)}>
          + New {label.toLowerCase()}
        </button>
      </header>

      {error ? <div className="banner">{error}</div> : null}

      <div className="alm-layout">
        <aside className="alm-list">
          {loading ? (
            <p className="alm-empty">Loading messages…</p>
          ) : messages.length === 0 ? (
            <p className="alm-empty">No {label.toLowerCase()} messages yet.</p>
          ) : (
            messages.map((message) => {
              const statusCount =
                kind === 'update'
                  ? message.recipients.filter((row) => row.seenAt || row.readAt).length
                  : message.recipients.filter((row) => row.acknowledgedAt).length
              return (
                <button
                  type="button"
                  key={message.id}
                  className={`alm-message${active?.id === message.id ? ' is-active' : ''}`}
                  onClick={() => setSelectedId(message.id)}
                >
                  <strong>{message.title}</strong>
                  <span>{message.date} · {message.sentAtIst || message.sentAt} IST</span>
                  <small>
                    {statusCount} of {message.recipients.length}{' '}
                    {kind === 'update' ? 'viewed' : 'acknowledged'}
                  </small>
                </button>
              )
            })
          )}
        </aside>

        <div className="alm-detail">
          {!active ? (
            <p className="alm-empty">Choose a message to see its class status.</p>
          ) : (
            <>
              <div className="alm-detail-head">
                <div>
                  <h3>{active.title}</h3>
                  <p>{active.date} · {active.sentAtIst || active.sentAt} IST · {active.target}</p>
                </div>
                <span className="alm-summary">
                  {kind === 'update'
                    ? `${viewed} of ${recipients.length} viewed`
                    : `${acknowledged} of ${recipients.length} acknowledged`}
                </span>
              </div>
              {active.body ? <p className="alm-body">{active.body}</p> : null}
              <div className="alm-table-wrap">
                <table className="alm-table">
                  <thead>
                    <tr>
                      <th>Class</th>
                      {kind === 'authorized-exit' ? <th>Students</th> : null}
                      <th>Status</th>
                      <th>Updated by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recipients.length === 0 ? (
                      <tr>
                        <td colSpan={kind === 'authorized-exit' ? 4 : 3} className="alm-empty">
                          No classes match the selected sections.
                        </td>
                      </tr>
                    ) : (
                      recipients.map((row) => {
                        const done =
                          kind === 'update'
                            ? Boolean(row.seenAt || row.readAt)
                            : Boolean(row.acknowledgedAt)
                        const timestamp =
                          kind === 'update'
                            ? row.seenAt || row.readAt
                            : row.acknowledgedAt
                        const actor =
                          kind === 'update'
                            ? row.seenBy || row.readBy
                            : row.acknowledgedBy
                        const actorEmail =
                          kind === 'update'
                            ? row.seenByEmail
                            : row.acknowledgedByEmail
                        return (
                          <tr key={classKey(row)}>
                            <td><strong>{row.label}</strong></td>
                            {kind === 'authorized-exit' ? (
                              <td>
                                {(row.students || []).map((student) => (
                                  <span className="alm-student" key={student.rollNo}>
                                    {student.name} · {student.rollNo}
                                  </span>
                                ))}
                                {row.exitTime ? <small>Exit time {row.exitTime}</small> : null}
                              </td>
                            ) : null}
                            <td>
                              <span className={`alm-status${done ? ' is-done' : ''}`}>
                                {done
                                  ? kind === 'update'
                                    ? 'Viewed'
                                    : 'Acknowledged'
                                  : kind === 'update'
                                    ? 'Not viewed'
                                    : 'Awaiting acknowledgement'}
                              </span>
                            </td>
                            <td>
                              {done
                                ? `${actor || 'Class leader'}${actorEmail ? ` (${actorEmail})` : ''}${timestamp ? ` · ${timestamp} IST` : ''}`
                                : '—'}
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {compose ? (
        <MessageComposer
          kind={kind}
          date={todayIso()}
          initialSections={selectedSections}
          onClose={() => setCompose(false)}
          onSent={() => {
            setCompose(false)
            setVersion((value) => value + 1)
          }}
        />
      ) : null}
    </section>
  )
}

function MessageComposer({ kind, date, initialSections, onClose, onSent }) {
  const [sections, setSections] = useState(() => [...initialSections])
  const [roster, setRoster] = useState({ key: '', rows: [] })
  const [students, setStudents] = useState([])
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [exitTime, setExitTime] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [grades, setGrades] = useState({ PU1: [], PU2: [] })
  const sectionsKey = sections.join('|')
  const authorizedExit = kind === 'authorized-exit'

  useEffect(() => {
    let alive = true
    api
      .filters()
      .then((payload) => {
        if (alive) setGrades(payload.grades || { PU1: [], PU2: [] })
      })
      .catch((err) => {
        if (alive) setError(err.message)
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const targetSections = sectionsKey ? sectionsKey.split('|') : []
    if (!authorizedExit || targetSections.length === 0) return undefined
    let alive = true
    Promise.all(
      targetSections.map((key) => {
        const [grade, section] = key.split(':')
        return api.rosterStudents({ grade, section, limit: 200 })
      })
    )
      .then((payloads) => {
        if (!alive) return
        const rows = payloads.flatMap((payload) => payload.rows || [])
        setRoster({ key: sectionsKey, rows })
        setStudents((current) => current.filter((rollNo) => rows.some((row) => row.rollNo === rollNo)))
      })
      .catch((err) => {
        if (alive) {
          setRoster({ key: sectionsKey, rows: [] })
          setError(err.message)
        }
      })
    return () => {
      alive = false
    }
  }, [authorizedExit, sectionsKey])

  const toggleSection = (key) => {
    setError('')
    setSections((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    )
  }

  const toggleStudent = (rollNo) => {
    setStudents((current) =>
      current.includes(rollNo)
        ? current.filter((item) => item !== rollNo)
        : [...current, rollNo]
    )
  }

  const submit = async (event) => {
    event.preventDefault()
    if (body.trim().length < 3) {
      setError('Write the message you want to send.')
      return
    }
    if (authorizedExit && sections.length === 0) {
      setError('Select at least one class.')
      return
    }
    if (authorizedExit && students.length === 0) {
      setError('Select at least one student.')
      return
    }

    setBusy(true)
    setError('')
    try {
      await api.sendMessage({
        type: kind,
        scope: authorizedExit ? 'SECTIONS' : 'ALL',
        sections: sections.map((key) => {
          const [grade, section] = key.split(':')
          return { grade, section }
        }),
        students: roster.rows
          .filter((student) => students.includes(student.rollNo))
          .map(({ rollNo }) => rollNo),
        exitTime: exitTime || null,
        date,
        title: title.trim(),
        body: body.trim(),
      })
      onSent()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ann-modal" role="presentation" onClick={onClose}>
      <div
        className="ann-dialog alm-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`New ${kind === 'update' ? 'update' : 'authorized exit'}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ann-dialog-head">
          <h3>New {kind === 'update' ? 'Update' : 'Authorized exit'}</h3>
          <button type="button" className="ghost-button" onClick={onClose}>Close</button>
        </div>
        <form onSubmit={submit}>
          <label className="ann-field">
            <span>Title (optional)</span>
            <input
              value={title}
              maxLength={120}
              placeholder={kind === 'update' ? 'Update' : 'Authorized exit'}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label className="ann-field">
            <span>Message</span>
            <textarea
              rows={4}
              maxLength={1000}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder={kind === 'update' ? 'Write an update for all class leaders.' : 'Add details for the authorized exit.'}
            />
          </label>

          {authorizedExit ? (
            <>
              <div className="alm-choice-block">
                <strong>Classes</strong>
                {['PU1', 'PU2'].map((grade) => (
                  <div className="alm-choice-group" key={grade}>
                    {(grades[grade] || []).map((item) => {
                      const key = `${grade}:${item.section}`
                      return (
                        <label className="alm-choice" key={key}>
                          <input
                            type="checkbox"
                            checked={sections.includes(key)}
                            onChange={() => toggleSection(key)}
                          />
                          {labelOf(grade, item.section)}
                        </label>
                      )
                    })}
                  </div>
                ))}
              </div>
              <label className="ann-field">
                <span>Exit time (optional)</span>
                <input type="time" value={exitTime} onChange={(event) => setExitTime(event.target.value)} />
              </label>
              <div className="alm-choice-block">
                <strong>Students</strong>
                {sections.length === 0 ? (
                  <p className="alm-empty">Select a class to load its students.</p>
                ) : roster.key !== sectionsKey ? (
                  <p className="alm-empty">Loading class rosters…</p>
                ) : roster.rows.length === 0 ? (
                  <p className="alm-empty">Select a class to load its students.</p>
                ) : (
                  <div className="alm-student-list">
                    {roster.rows.map((student) => (
                      <label className="alm-choice" key={student.rollNo}>
                        <input
                          type="checkbox"
                          checked={students.includes(student.rollNo)}
                          onChange={() => toggleStudent(student.rollNo)}
                        />
                        {student.name} · {student.rollNo} · {labelOf(student.grade, student.section)}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="alm-hint">This message is delivered to every class leader and is not sent to class teachers.</p>
          )}

          {error ? <p className="ann-error">{error}</p> : null}
          <div className="ann-actions">
            <button type="button" className="ghost-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="ann-open" disabled={busy || (authorizedExit && roster.key !== sectionsKey)}>
              {busy ? 'Sending…' : 'Send'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
