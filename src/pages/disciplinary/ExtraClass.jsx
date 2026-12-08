import { api } from '../../lib/api.js'
import { ExcelSheet } from '../../components/ExcelSheet.jsx'

// The after-school extra class. Only students whose exit restriction the class
// teacher acknowledged reach this sheet: absent and excused students are
// already accounted for by the class teacher.
const WINDOW_LABEL = '3:30 pm – 5:30 pm'

const statusChip = (status) => {
  if (status === 'attended') return { className: 'is-ok', label: 'Turned up' }
  if (status === 'missed') return { className: 'is-alert', label: 'Did not turn up' }
  return { className: 'is-pending', label: 'Not marked' }
}

export default function ExtraClass({ data, date, busy, run }) {
  const rows = data?.rows || []
  const summary = data?.summary || { total: 0, attended: 0, missed: 0, pending: 0 }

  const mark = (row, status) =>
    run(
      `${row.rollNo}-${status}`,
      () => api.disciplinaryMarkExtraClass(row.rollNo, { date, status }),
      status === 'clear'
        ? `${row.name}'s turnout cleared.`
        : `${row.name} marked ${status === 'attended' ? 'present' : 'absent'} for the extra class.`
    )

  return (
    <div className="dc-stack">
      <section className="dc-stats">
        {[
          { key: 'total', label: 'For extra class', value: summary.total },
          { key: 'attended', label: 'Turned up', value: summary.attended, tone: 'is-ok' },
          { key: 'missed', label: 'Did not turn up', value: summary.missed, tone: 'is-alert' },
          { key: 'pending', label: 'Not marked', value: summary.pending },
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
        title="Extra class turnout"
        meta={`${rows.length} student${rows.length === 1 ? '' : 's'} · ${WINDOW_LABEL}`}
        note="Students whose exit restriction the class teacher acknowledged. Record whether each one turned up for the extra class; students marked Turned up appear in the Approval Dashboard."
        columns={[
          'Sl. no.',
          'Class',
          'Roll no',
          'Student',
          'Exit restriction',
          'Acknowledged by',
          'Extra class',
          'Turnout',
        ]}
      >
        {rows.length === 0 ? (
          <tr>
            <td className="xls-empty" colSpan={8}>
              No acknowledged exit restrictions for this date, so nobody is on the extra class list.
            </td>
          </tr>
        ) : (
          rows.map((row, index) => {
            const chip = statusChip(row.status)
            const rowBusy = busy.startsWith(`${row.rollNo}-`)
            return (
              <tr key={row.rollNo} className="xls-row">
                <td className="xls-no">{index + 1}</td>
                <td className="xls-time">{row.classLabel}</td>
                <td className="xls-time">{row.rollNo}</td>
                <td className="xls-name">{row.name}</td>
                <td>{row.reason || '—'}</td>
                <td>
                  {row.acknowledgedBy || 'Class teacher'}
                  {row.acknowledgedAt ? (
                    <span className="xls-sub-text">Acknowledged {row.acknowledgedAt}</span>
                  ) : null}
                </td>
                <td>
                  <span className={`xls-badge ${chip.className}`}>{chip.label}</span>
                  {row.markedAt ? (
                    <span className="xls-sub-text">
                      {row.markedAt}
                      {row.markedBy ? ` · by ${row.markedBy}` : ''}
                    </span>
                  ) : null}
                </td>
                <td className="xls-actions">
                  <div className="dc-actions">
                    <button
                      type="button"
                      className="tap is-good"
                      disabled={rowBusy || row.status === 'attended'}
                      onClick={() => mark(row, 'attended')}
                    >
                      Turned up
                    </button>
                    <button
                      type="button"
                      className="tap is-quiet"
                      disabled={rowBusy || row.status === 'missed'}
                      onClick={() => mark(row, 'missed')}
                    >
                      Did not turn up
                    </button>
                    {row.status ? (
                      <button
                        type="button"
                        className="tap is-quiet"
                        disabled={rowBusy}
                        onClick={() => mark(row, 'clear')}
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            )
          })
        )}
      </ExcelSheet>
    </div>
  )
}
