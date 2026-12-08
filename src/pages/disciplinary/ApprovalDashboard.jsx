import { useState } from 'react'
import { api } from '../../lib/api.js'
import { ExcelSheet } from '../../components/ExcelSheet.jsx'

const isNcReason = (reason = '') => /(?:\bncs?\b|non[-\s]?compliance)/i.test(reason)

const statusLabel = {
  acknowledged: 'Acknowledged',
  absent: 'Absent',
  excused: 'Excused',
}

export default function ApprovalDashboard({ data, date, busy, run }) {
  const rows = (data?.rows || []).filter((row) => row.status === 'attended')
  const [activeRow, setActiveRow] = useState(null)
  const submitted = rows.filter((row) => row.approvalId).length

  return (
    <div className="dc-stack">
      <section className="dc-stats">
        {[
          { key: 'attended', label: 'Turned up', value: rows.length, tone: 'is-ok' },
          { key: 'submitted', label: 'Approval submitted', value: submitted },
          { key: 'pending', label: 'Awaiting approval', value: rows.length - submitted },
        ].map((item) => (
          <div key={item.key} className="dc-stat">
            <span className="dc-stat-label">{item.label}</span>
            <strong className={`dc-stat-value${item.tone ? ` ${item.tone}` : ''}`}>
              {item.value}
            </strong>
          </div>
        ))}
      </section>

      <ExcelSheet
        title="Approval dashboard"
        meta={`${rows.length} student${rows.length === 1 ? '' : 's'} · ${date}`}
        note="Students marked Turned up appear here. Submit an ID, confirm NC reduction when applicable, and set the status."
        columns={[
          'Sl. no.',
          'Class',
          'Roll no',
          'Student',
          'Reason',
          'Unique ID',
          'NC reduced?',
          'Status',
          'Approval',
        ]}
      >
        {rows.length === 0 ? (
          <tr>
            <td className="xls-empty" colSpan={9}>
              No students have been marked Turned up for this date.
            </td>
          </tr>
        ) : (
          rows.map((row, index) => {
            const ncReason = isNcReason(row.reason)
            const rowBusy = busy === `approval-${row.rollNo}`
            return (
              <tr key={row.rollNo} className="xls-row">
                <td className="xls-no">{index + 1}</td>
                <td className="xls-time">{row.classLabel}</td>
                <td className="xls-time">{row.rollNo}</td>
                <td className="xls-name">{row.name}</td>
                <td>{row.reason || '—'}</td>
                <td>{row.approvalId || '—'}</td>
                <td>
                  {ncReason
                    ? row.ncReduced === true
                      ? 'Yes'
                      : row.ncReduced === false
                        ? 'No'
                        : 'Not confirmed'
                    : '—'}
                </td>
                <td>
                  {row.approvalStatus ? (
                    <span className={`xls-badge ${row.approvalStatus === 'acknowledged' ? 'is-ok' : 'is-alert'}`}>
                      {statusLabel[row.approvalStatus] || row.approvalStatus}
                    </span>
                  ) : (
                    <span className="xls-badge is-pending">Not set</span>
                  )}
                  {row.approvedAt ? (
                    <span className="xls-sub-text">
                      {row.approvedAt}{row.approvedBy ? ` · by ${row.approvedBy}` : ''}
                    </span>
                  ) : null}
                </td>
                <td className="xls-actions">
                  <button
                    type="button"
                    className="tap is-good"
                    disabled={rowBusy}
                    onClick={() => setActiveRow(row)}
                  >
                    {rowBusy ? 'Saving…' : row.approvalId ? 'Edit' : 'Submit'}
                  </button>
                </td>
              </tr>
            )
          })
        )}
      </ExcelSheet>

      {activeRow ? (
        <ApprovalForm
          row={activeRow}
          date={date}
          busy={busy === `approval-${activeRow.rollNo}`}
          run={run}
          onClose={() => setActiveRow(null)}
        />
      ) : null}
    </div>
  )
}

function ApprovalForm({ row, date, busy, run, onClose }) {
  const [uniqueId, setUniqueId] = useState(row.approvalId || '')
  const [ncReduced, setNcReduced] = useState(
    row.ncReduced === true ? 'yes' : row.ncReduced === false ? 'no' : ''
  )
  const [status, setStatus] = useState(row.approvalStatus || '')
  const [error, setError] = useState('')
  const ncReason = isNcReason(row.reason)

  const submit = async (event) => {
    event.preventDefault()
    if (!uniqueId.trim()) {
      setError('Enter the unique ID.')
      return
    }
    if (ncReason && !ncReduced) {
      setError('Confirm whether you have reduced the NC.')
      return
    }
    if (!status) {
      setError('Choose a status.')
      return
    }

    const saved = await run(
      `approval-${row.rollNo}`,
      () =>
        api.disciplinarySubmitApproval(row.rollNo, {
          date,
          uniqueId: uniqueId.trim(),
          ncReduced: ncReason ? ncReduced === 'yes' : null,
          status,
        }),
      `Approval saved for ${row.name}.`
    )
    if (saved) onClose()
  }

  return (
    <div className="dc-modal-overlay" role="presentation" onClick={onClose}>
      <section
        className="dc-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dc-approval-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="dc-modal-head">
          <div>
            <h2 id="dc-approval-title">Submit approval</h2>
            <p>{row.name} · {row.rollNo} · {row.classLabel}</p>
          </div>
          <button type="button" className="ghost-button" onClick={onClose}>Close</button>
        </header>

        <form onSubmit={submit}>
          <label className="dc-form-field">
            <span>Unique ID</span>
            <input
              autoFocus
              type="text"
              maxLength={100}
              value={uniqueId}
              placeholder="Enter a unique ID"
              onChange={(event) => setUniqueId(event.target.value)}
            />
          </label>

          {ncReason ? (
            <fieldset className="dc-form-field dc-nc-confirm">
              <legend>Have you reduced the NC?</legend>
              <label>
                <input
                  type="radio"
                  name={`nc-reduced-${row.rollNo}`}
                  value="yes"
                  checked={ncReduced === 'yes'}
                  onChange={() => setNcReduced('yes')}
                />
                Yes
              </label>
              <label>
                <input
                  type="radio"
                  name={`nc-reduced-${row.rollNo}`}
                  value="no"
                  checked={ncReduced === 'no'}
                  onChange={() => setNcReduced('no')}
                />
                No
              </label>
            </fieldset>
          ) : null}

          <label className="dc-form-field">
            <span>Status</span>
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Choose status</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="absent">Absent</option>
              <option value="excused">Excused</option>
            </select>
          </label>

          {error ? <p className="dc-form-error" role="alert">{error}</p> : null}
          <div className="dc-modal-actions">
            <button type="button" className="ghost-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="action-button" disabled={busy}>
              {busy ? 'Saving…' : 'Submit'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
