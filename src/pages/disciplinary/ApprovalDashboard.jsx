import { useState } from 'react'
import { api } from '../../lib/api.js'
import { ExcelSheet } from '../../components/ExcelSheet.jsx'

const isNcReason = (reason = '') => {
  const withoutNegatedNc = String(reason || '').replace(/\bnon[-\s]?ncs?\b/gi, '')
  return /(?:\bncs?\b|non[-\s]?compliance)/i.test(withoutNegatedNc)
}

export default function ApprovalDashboard({ data, date, busy, run }) {
  const rows = (data?.rows || []).filter((row) => row.status === 'attended')
  const [activeRow, setActiveRow] = useState(null)
  const submitted = rows.filter((row) => row.approvalId).length

  const setStatus = async (row, status) => {
    if (status === (row.approvalStatus || '')) return
    await run(
      `approval-status-${row.rollNo}`,
      () => api.disciplinarySetApprovalStatus(row.rollNo, { date, status }),
      `${row.name} marked ${status || 'pending'}.`
    )
  }

  const reduceNc = async (row) => {
    await run(
      `approval-nc-${row.rollNo}`,
      () => api.disciplinaryReduceApprovalNc(row.rollNo, { date }),
      `One NC reduced for ${row.name}.`
    )
  }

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
        note="Set each student’s status from the dropdown, submit a unique ID, and reduce NC counts with the minus button."
        columns={[
          'Sl. no.',
          'Class',
          'Roll no',
          'Student',
          'Reason',
          'Unique ID',
          'NC count',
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
            const rowBusy = [
              `approval-${row.rollNo}`,
              `approval-status-${row.rollNo}`,
              `approval-nc-${row.rollNo}`,
            ].includes(busy)
            return (
              <tr key={row.rollNo} className="xls-row">
                <td className="xls-no">{index + 1}</td>
                <td className="xls-time">{row.classLabel}</td>
                <td className="xls-time">{row.rollNo}</td>
                <td className="xls-name">{row.name}</td>
                <td>{row.reason || '—'}</td>
                <td>{row.approvalId || '—'}</td>
                <td>
                  {ncReason ? (
                    <div className="dc-nc-control">
                      <strong>{Number(row.ncCount) || 0}</strong>
                      <button
                        type="button"
                        className="dc-nc-reduce"
                        aria-label={`Reduce one NC for ${row.name}`}
                        title="Reduce one NC"
                        disabled={rowBusy || !(Number(row.ncCount) > 0)}
                        onClick={() => reduceNc(row)}
                      >
                        −
                      </button>
                    </div>
                  ) : '—'}
                </td>
                <td>
                  <select
                    className="dc-status-select"
                    aria-label={`Approval status for ${row.name}`}
                    value={row.approvalStatus || ''}
                    disabled={rowBusy}
                    onChange={(event) => setStatus(row, event.target.value)}
                  >
                    <option value="">Pending</option>
                    <option value="acknowledged">Acknowledged</option>
                    <option value="absent">Absent</option>
                    <option value="excused">Excused</option>
                  </select>
                  {row.approvalStatus && row.approvedAt ? (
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
                    onClick={() => setActiveRow({ ...row, ncRelated: ncReason })}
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
          ncRelated={activeRow.ncRelated}
          busy={busy === `approval-${activeRow.rollNo}`}
          run={run}
          onClose={() => setActiveRow(null)}
        />
      ) : null}
    </div>
  )
}

function ApprovalForm({ row, date, ncRelated, busy, run, onClose }) {
  const [uniqueId, setUniqueId] = useState(row.approvalId || '')
  const [ncReducedConfirmed, setNcReducedConfirmed] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    if (!uniqueId.trim()) {
      setError('Enter the unique ID.')
      return
    }
    if (ncRelated && !ncReducedConfirmed) {
      setError('Confirm that you have reduced the NC.')
      return
    }

    const saved = await run(
      `approval-${row.rollNo}`,
      () =>
        api.disciplinarySubmitApproval(row.rollNo, {
          date,
          uniqueId: uniqueId.trim(),
          ncReducedConfirmed,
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
            <h2 id="dc-approval-title">Submit unique ID</h2>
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

          {ncRelated ? (
            <label className="dc-form-field dc-nc-confirm">
              <span>
                <input
                  type="checkbox"
                  checked={ncReducedConfirmed}
                  onChange={(event) => {
                    setNcReducedConfirmed(event.target.checked)
                    setError('')
                  }}
                />
                Have you reduced the NC?
              </span>
            </label>
          ) : null}

          {error ? <p className="dc-form-error" role="alert">{error}</p> : null}
          <div className="dc-modal-actions">
            <button type="button" className="ghost-button" onClick={onClose}>Cancel</button>
            <button
              type="submit"
              className="action-button"
              disabled={busy || (ncRelated && !ncReducedConfirmed)}
            >
              {busy ? 'Saving…' : 'Submit'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
