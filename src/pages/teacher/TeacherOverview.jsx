import { useState } from 'react'
import { api } from '../../lib/api.js'
import { routeHref } from '../../lib/router.js'

// The class teacher's landing screen: today's numbers for the section, each
// row linking to the screen that carries the detail.
const Stat = ({ label, value, note, tone }) => (
  <div className={`stat${tone ? ` is-${tone}` : ''}`}>
    <span className="stat-label">{label}</span>
    <span className="stat-value">{value}</span>
    {note ? <span className="stat-note">{note}</span> : null}
  </div>
)

export default function TeacherOverview({ data, grade, section, date, busy, run }) {
  const summary = data.attendance?.summary || { present: 0, absent: 0, late: 0, nc: 0 }
  const roster = (data.attendance?.rows || []).length
  const ncStudents = Array.isArray(data.nc.students)
    ? data.nc.students
    : (data.attendance?.rows || []).filter((row) => row.ncFlag)
  const exitOpen = (data.exit || []).filter((row) =>
    ['pending', 'acknowledged'].includes(row.status)
  ).length
  const adminRows = data.adminData?.rows || []
  // Every uploaded row is set from its own dropdown, so the count of rows
  // still pending is what needs attention here.
  const adminPending = adminRows.filter(
    (row) => !row.status || row.status === 'pending'
  ).length
  const closedAt = data.check?.submittedAt || null
  const [messageType, setMessageType] = useState('update')
  const sentMessage = data.message || null

  const rows = [
    {
      key: 'attendance',
      label: 'Attendance',
      href: routeHref('teacher/attendance'),
      value: `${summary.present} present`,
      detail: `${summary.absent} absent · ${summary.late} late`,
      tone: summary.absent ? 'alert' : 'ok',
    },
    {
      key: 'buses',
      label: 'Late bus arrivals',
      href: routeHref('teacher/buses'),
      value: `${data.lateBuses.length}`,
      detail: data.lateBuses.length ? 'students on a late bus' : 'All buses on time',
      tone: data.lateBuses.length ? 'alert' : 'ok',
    },
    {
      key: 'exit',
      label: 'Exit restrictions',
      href: routeHref('teacher/attendance'),
      value: `${exitOpen} open`,
      detail: `${(data.exit || []).length} flagged today`,
      tone: exitOpen ? 'alert' : 'ok',
    },
    {
      key: 'entry',
      label: 'Entry checks',
      href: routeHref('teacher/attendance'),
      value: `${(data.entry || []).length}`,
      detail: data.entry.length ? 'subject checks with you' : 'Nothing pending',
      tone: data.entry.length ? 'alert' : 'ok',
    },
    {
      key: 'nc',
      label: 'Students with an NC',
      href: routeHref('teacher/nc'),
      value: `${ncStudents.length}`,
      detail: data.nc.updatedInNe ? 'Count updated in NE' : 'NE update pending',
      tone: ncStudents.length ? 'alert' : 'ok',
    },
    {
      key: 'admin-data',
      label: 'ER for the day',
      href: routeHref('teacher/admin-data'),
      value: `${adminRows.length} rows`,
      detail: !adminRows.length
        ? 'Nothing uploaded'
        : adminPending
          ? `${adminPending} still pending`
          : 'All set',
      tone: adminPending ? 'alert' : 'ok',
    },
  ]

  const open = rows.filter((row) => row.tone === 'alert').length

  return (
    <>
      <div className="stat-grid">
        <Stat
          label="Present"
          value={summary.present}
          note={`of ${roster} on the roster`}
          tone={roster && summary.present === roster ? 'ok' : undefined}
        />
        <Stat
          label="Absent"
          value={summary.absent}
          note={summary.late ? `${summary.late} late` : 'No late marks'}
          tone={summary.absent ? 'alert' : 'ok'}
        />
        <Stat
          label="Late buses"
          value={data.lateBuses.length}
          note={data.lateBuses.length ? 'Students affected' : 'None today'}
          tone={data.lateBuses.length ? 'alert' : 'ok'}
        />
        <Stat
          label="NC count"
          value={data.nc.count ?? '-'}
          note={data.nc.updatedInNe ? 'Updated in NE' : 'Not updated in NE'}
          tone={data.nc.updatedInNe ? 'ok' : 'warn'}
        />
      </div>

      <section className="t-card">
        <div className="t-card-head">
          <h2>Section overview</h2>
          <span className={`t-count${open ? ' is-alert' : ' is-ok'}`}>
            {open ? `${open} need attention` : 'All clear'}
          </span>
        </div>
        <div className="t-body">
          <ul className="ov-list">
            {rows.map((row) => (
              <li key={row.key} className="ov-item">
                <a href={row.href}>{row.label}</a>
                <span className="ov-detail">{row.detail}</span>
                <span className={`t-count${row.tone === 'alert' ? ' is-alert' : ''}`}>
                  {row.value}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* The day is closed once the attendance, the daily NC count with its NE
          update and the class leader message are all done; the leader and the
          super admin sheets read the closed time from here. */}
      <section className="t-card">
        <div className="t-card-head">
          <h2>Daily check</h2>
          <span className={`t-count${closedAt ? ' is-ok' : ' is-alert'}`}>
            {closedAt ? `Closed ${closedAt}` : 'Open'}
          </span>
        </div>
        <div className="t-body">
          <p className="t-row-sub">
            Close the day when attendance, the NC count and the class leader message are
            done.
          </p>
          <div className="t-inline">
            <select
              className="form-input"
              aria-label="Class leader message type"
              value={messageType}
              disabled={Boolean(closedAt)}
              onChange={(event) => setMessageType(event.target.value)}
            >
              <option value="update">Update</option>
              <option value="authorized-exit">Authorized exit</option>
            </select>
            <button
              type="button"
              className="tap is-quiet"
              disabled={Boolean(closedAt) || busy === 'send-message'}
              onClick={() =>
                run(
                  'send-message',
                  () => api.teacherMessage({ grade, section, date, type: messageType }),
                  `Message sent to the ${data.label} class leader.`
                )
              }
            >
              {busy === 'send-message' ? 'Sending…' : 'Send to class leader'}
            </button>
          </div>
          <p className="t-row-sub">
            {sentMessage
              ? `Last message: ${sentMessage.title} at ${sentMessage.sentAt}` +
                (sentMessage.seenAt ? ' · seen' : ' · not seen yet')
              : 'No message sent today.'}
          </p>
          <button
            type="button"
            className="tap"
            disabled={Boolean(closedAt) || busy === 'check-close'}
            onClick={() =>
              run(
                'check-close',
                () => api.teacherClose({ grade, section, date }),
                `Daily check closed for ${data.label}.`
              )
            }
          >
            {busy === 'check-close' ? 'Closing…' : closedAt ? 'Day closed' : 'Close the day'}
          </button>
        </div>
      </section>
    </>
  )
}
