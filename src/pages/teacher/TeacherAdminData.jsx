import { Fragment, useState } from 'react'
import { api } from '../../lib/api.js'
import { ExcelSheet } from '../../components/ExcelSheet.jsx'

// The coordinator enters the day's restrictions in the admin Data entry
// screen. The class teacher reads them out in class, acknowledges receipt of
// exactly that upload, and ticks each student off one row at a time.
const STATUS_LABELS = {
  pending: 'Pending',
  acknowledged: 'Acknowledged',
  absent: 'Absent',
  excused: 'Excused',
  resolved: 'Resolved',
  'handed over': 'Handed over',
}

const statusClass = (status) => {
  if (status === 'resolved') return 'is-ok'
  if (status === 'absent') return 'is-alert'
  if (status === 'excused' || status === 'handed over') return 'is-blue'
  if (status === 'acknowledged') return 'is-pending'
  return 'is-neutral'
}

export default function TeacherAdminData({ data, grade, section, date, busy, run }) {
  const admin = data.adminData || { rows: [] }
  const rows = admin.rows || []
  // The inline form collects the reason, approver or resolution note the API
  // needs for each status change.
  const [form, setForm] = useState(null)
  const [value, setValue] = useState('')
  // The announcement covers the exact upload; a later admin edit needs a
  // fresh announcement and acknowledgement.
  const announced = Boolean(admin.announcedAt) && (admin.announcedCount || 0) === rows.length
  const acknowledged =
    announced && Boolean(admin.acknowledgedAt) && (admin.acknowledgedCount || 0) === rows.length

  const openForm = (row, mode) => {
    setForm({ rollNo: row.rollNo, type: row.type, mode })
    setValue('')
  }

  const closeForm = () => {
    setForm(null)
    setValue('')
  }

  const saveStatus = async (row) => {
    const mode = form?.mode
    const id = `admin-${row.type}-${row.rollNo}-${mode}`
    const call =
      row.type === 'exit'
        ? mode === 'absent'
          ? () => api.teacherExit(row.rollNo, 'absent', { grade, section, date, reason: value })
          : mode === 'excuse'
            ? () => api.teacherExit(row.rollNo, 'excuse', { grade, section, date, approver: value })
            : () => api.teacherExit(row.rollNo, 'resolve', { grade, section, date, note: value })
        : mode === 'handover'
          ? () => api.teacherEntry(row.rollNo, 'handover', { grade, section, date, note: value })
          : mode === 'submitted'
            ? () =>
                api.teacherEntry(row.rollNo, 'submitted', {
                  grade,
                  section,
                  date,
                  cleared: row.subjects || [],
                })
            : () => api.teacherEntry(row.rollNo, 'absent', { grade, section, date, note: value })
    const notice =
      mode === 'absent'
        ? `${row.name} marked absent.`
        : mode === 'excuse'
          ? `${row.name} excused.`
                      : mode === 'resolve'
            ? `${row.name}'s restriction resolved.`
            : mode === 'submitted'
              ? `${row.name} submitted.`
              : `${row.name} handed over to administration.`
    const ok = await run(id, call, notice)
    // Keep the form (and what was typed) when the server rejects the change.
    if (ok) closeForm()
  }

  return (
    <div className="t-stack">
      <section className="t-card">
        <div className="t-card-head">
          <h2>Admin upload for {data.label}</h2>
          <span
            className={`t-count${acknowledged ? ' is-ok' : announced ? ' is-alert' : ''}`}
          >
            {acknowledged ? 'Acknowledged' : announced ? 'Announced' : `${rows.length} to announce`}
          </span>
        </div>
        <div className="t-body">
          <p className="t-row-sub">
            Announce the uploaded rows to the class first, then acknowledge that you have
            received and read them out.
          </p>
          <div className="t-actions">
            <button
              type="button"
              className="tap"
              disabled={rows.length === 0 || announced || busy === 'admin-announce'}
              onClick={() =>
                run(
                  'admin-announce',
                  () => api.teacherAnnounceAdmin({ grade, section, date }),
                  'Announced to the class.'
                )
              }
            >
              {busy === 'admin-announce' ? 'Saving…' : '1. Announce in class'}
            </button>
            <button
              type="button"
              className="tap is-good"
              disabled={!announced || acknowledged || busy === 'admin-ack'}
              title={announced ? 'Acknowledge the upload' : 'Announce it in class first'}
              onClick={() =>
                run(
                  'admin-ack',
                  () => api.teacherAckAdmin({ grade, section, date }),
                  'Admin upload acknowledged.'
                )
              }
            >
              {busy === 'admin-ack' ? 'Saving…' : '2. Acknowledge upload'}
            </button>
          </div>
          <p className="t-row-sub">
            {announced
              ? `Announced at ${admin.announcedAt}${admin.announcedBy ? ` by ${admin.announcedBy}` : ''}.`
              : admin.announcedAt
                ? 'The admin upload changed since you announced it. Announce the new rows again.'
                : 'Not announced yet.'}
            {acknowledged
              ? ` Acknowledged at ${admin.acknowledgedAt}${admin.acknowledgedBy ? ` by ${admin.acknowledgedBy}` : ''}.`
              : ''}
          </p>
          {rows.length === 0 ? (
            <p className="t-row-sub">The admin has not uploaded any rows for this section on this date.</p>
          ) : null}
        </div>
      </section>

      <ExcelSheet
        title="Uploaded rows"
        meta={`${rows.length} row${rows.length === 1 ? '' : 's'}`}
        note="Rows the coordinator uploaded for this date, with the status you set for each student."
        columns={['Sl. no.', 'Type', 'Roll no', 'Student', 'Uploaded detail', 'Status', 'Actions']}
      >
        {rows.length === 0 ? (
          <tr>
            <td className="xls-empty" colSpan={7}>
              Nothing uploaded by the admin today.
            </td>
          </tr>
        ) : (
          rows.map((row, index) => {
            const rowBusy = busy.startsWith(`admin-${row.type}-${row.rollNo}`)
            const isExit = row.type === 'exit'
            const closed = row.status === 'resolved' || row.status === 'handed over'
            const formHere = form?.rollNo === row.rollNo && form?.type === row.type

            return (
              <Fragment key={`${row.type}-${row.rollNo}`}>
                <tr className="xls-row">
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
                    <span className={`xls-badge ${statusClass(row.status)}`}>
                      {STATUS_LABELS[row.status] || row.status || 'Pending'}
                    </span>
                  </td>
                  <td className="xls-actions">
                    <div className="t-actions">
                      {isExit ? (
                        <>
                          <button
                            type="button"
                            className="tap"
                            disabled={rowBusy || row.status !== 'pending'}
                            title={
                              row.status !== 'pending'
                                ? 'Already acknowledged'
                                : 'Acknowledge this restriction'
                            }
                            onClick={() =>
                              run(
                                `admin-exit-${row.rollNo}-acknowledge`,
                                () =>
                                  api.teacherExit(row.rollNo, 'acknowledge', {
                                    grade,
                                    section,
                                    date,
                                  }),
                                `${row.name} acknowledged.`
                              )
                            }
                          >
                            Acknowledge
                          </button>
                          <button
                            type="button"
                            className="tap is-quiet"
                            disabled={rowBusy || closed}
                            onClick={() => openForm(row, 'absent')}
                          >
                            Absent
                          </button>
                          <button
                            type="button"
                            className="tap is-quiet"
                            disabled={rowBusy || closed}
                            onClick={() => openForm(row, 'excuse')}
                          >
                            Excused
                          </button>
                          <button
                            type="button"
                            className="tap is-good"
                            disabled={rowBusy || row.status !== 'acknowledged'}
                            title={
                              row.status !== 'acknowledged'
                                ? 'Acknowledge before resolving'
                                : 'Resolve with a note'
                            }
                            onClick={() => openForm(row, 'resolve')}
                          >
                            Resolved
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="tap is-good"
                            disabled={rowBusy || closed}
                            title="Clear every pending subject"
                            onClick={() =>
                              run(
                                `admin-entry-${row.rollNo}-submitted`,
                                () =>
                                  api.teacherEntry(row.rollNo, 'submitted', {
                                    grade,
                                    section,
                                    date,
                                    cleared: row.subjects || [],
                                  }),
                                `${row.name} submitted.`
                              )
                            }
                          >
                            Submitted
                          </button>
                          <button
                            type="button"
                            className="tap is-quiet"
                            disabled={rowBusy || closed}
                            onClick={() => openForm(row, 'absent')}
                          >
                            Absent
                          </button>
                          <button
                            type="button"
                            className="tap"
                            disabled={rowBusy || closed}
                            onClick={() => openForm(row, 'handover')}
                          >
                            Hand over
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>

                {formHere ? (
                  <tr className="xls-sub">
                    <td colSpan={7}>
                      <div className="t-inline">
                        <input
                          className="form-input"
                          value={value}
                          placeholder={
                            form.mode === 'absent'
                              ? 'Reason for absence'
                              : form.mode === 'excuse'
                                ? 'Approved by'
                                : form.mode === 'handover'
                                  ? 'Note for administration (optional)'
                                  : 'Short resolution note'
                          }
                          onChange={(event) => setValue(event.target.value)}
                        />
                        <button
                          type="button"
                          className="tap"
                          disabled={rowBusy}
                          onClick={() => saveStatus(row)}
                        >
                          Save
                        </button>
                        <button type="button" className="tap is-quiet" onClick={closeForm}>
                          Cancel
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            )
          })
        )}
      </ExcelSheet>
    </div>
  )
}
