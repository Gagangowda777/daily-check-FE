import { useState } from 'react'
import { api } from '../../lib/api.js'
import { ExcelSheet } from '../../components/ExcelSheet.jsx'

// The coordinator enters the day's restrictions in the admin Data entry
// screen. The class teacher reads them out in class, then sets each student's
// status straight from the row the coordinator uploaded.
const STATUS_LABELS = {
  pending: 'Pending',
  acknowledged: 'Acknowledged',
  absent: 'Absent',
  excused: 'Excused',
  resolved: 'Resolved',
  'handed over': 'Handed over',
}

// Pending is where an upload starts; it is shown but not offered as a choice,
// because setting it back is not a status the register has.
const EXIT_STATUSES = ['pending', 'acknowledged', 'absent', 'excused', 'resolved']
const ENTRY_STATUSES = ['pending', 'absent', 'resolved', 'handed over']

const statusesFor = (type) => (type === 'exit' ? EXIT_STATUSES : ENTRY_STATUSES)

// The sheet shows one restriction type at a time; the two uploads never mix.
const TYPE_FILTERS = [
  { id: 'exit', label: 'Exit' },
  { id: 'entry', label: 'Entry' },
]

export default function TeacherAdminData({ data, grade, section, date, busy, run }) {
  const admin = data.adminData || { rows: [] }
  const rows = admin.rows || []
  const [typeFilter, setTypeFilter] = useState('exit')
  const shown = rows.filter((row) => row.type === typeFilter)

  // One status, one request: the teacher picks from the dropdown and the row
  // is updated without asking for a reason, approver or note.
  const setStatus = async (row, next) => {
    if (!next || next === row.status) return
    const id = `admin-${row.type}-${row.rollNo}-${next}`
    const call =
      row.type === 'exit'
        ? next === 'acknowledged'
          ? () => api.teacherExit(row.rollNo, 'acknowledge', { grade, section, date })
          : next === 'absent'
            ? () => api.teacherExit(row.rollNo, 'absent', { grade, section, date })
            : next === 'excused'
              ? () => api.teacherExit(row.rollNo, 'excuse', { grade, section, date })
              : () => api.teacherExit(row.rollNo, 'resolve', { grade, section, date })
        : next === 'absent'
          ? () => api.teacherEntry(row.rollNo, 'absent', { grade, section, date })
          : next === 'handed over'
            ? () => api.teacherEntry(row.rollNo, 'handover', { grade, section, date })
            : () =>
                api.teacherEntry(row.rollNo, 'submitted', {
                  grade,
                  section,
                  date,
                  // Resolving from the dropdown means every subject shown on the
                  // row is cleared; a row that only carries a joined reason has
                  // no subject list yet, so it is read from that text.
                  cleared: row.subjects?.length
                    ? row.subjects
                    : String(row.detail || '')
                        .split(',')
                        .map((subject) => subject.trim())
                        .filter((subject) => subject && subject !== 'All subjects'),
                })

    await run(id, call, `${row.name} marked ${STATUS_LABELS[next].toLowerCase()}.`)
  }

  return (
    <div className="t-stack">
      <ExcelSheet
        title="Uploaded rows"
        meta={`${shown.length} of ${rows.length} row${rows.length === 1 ? '' : 's'}`}
        note="Rows the coordinator uploaded for this date. Set each student's status from the dropdown."
        toolbar={
          <div className="pills" role="group" aria-label="Filter by restriction type">
            {TYPE_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`pill${typeFilter === item.id ? ' is-active' : ''}`}
                aria-pressed={typeFilter === item.id}
                onClick={() => setTypeFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        }
        columns={['Sl. no.', 'Type', 'Roll no', 'Student', 'Uploaded detail', 'Status']}
      >
        {rows.length === 0 ? (
          <tr>
            <td className="xls-empty" colSpan={6}>
              Nothing uploaded by the admin today.
            </td>
          </tr>
        ) : shown.length === 0 ? (
          <tr>
            <td className="xls-empty" colSpan={6}>
              No {typeFilter === 'exit' ? 'exit' : 'entry'} restrictions uploaded today.
            </td>
          </tr>
        ) : (
          shown.map((row, index) => {
            const rowBusy = busy.startsWith(`admin-${row.type}-${row.rollNo}`)
            const isExit = row.type === 'exit'
            const current = row.status || 'pending'

            return (
              <tr key={`${row.type}-${row.rollNo}`} className="xls-row">
                <td className="xls-no">{index + 1}</td>
                <td>
                  <span className={`xls-badge ${isExit ? 'is-late' : 'is-blue'}`}>
                    {isExit ? 'Exit' : 'Entry'}
                  </span>
                </td>
                <td className="xls-time">{row.rollNo}</td>
                <td className="xls-name">{row.name}</td>
                <td>
                  {row.detail}
                  {row.category ? <span className="xls-sub-text">{row.category}</span> : null}
                </td>
                <td>
                  <select
                    className={`t-status-select st-${current.replace(/\s+/g, '-')}`}
                    aria-label={`Status for ${row.name}`}
                    value={current}
                    disabled={rowBusy}
                    onChange={(event) => setStatus(row, event.target.value)}
                  >
                    {statusesFor(row.type).map((status) => (
                      <option key={status} value={status} disabled={status === 'pending'}>
                        {STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            )
          })
        )}
      </ExcelSheet>
    </div>
  )
}
