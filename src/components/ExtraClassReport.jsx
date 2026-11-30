import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api.js'
import { downloadTablePdf } from '../lib/pdf.js'
import './extrareport.css'

// The extra class report: every student whose exit restriction the class
// teacher acknowledged, and how many of those days they actually served.
const PERIODS = [
  { id: 'daily', label: 'Daily' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'yearly', label: 'Yearly' },
]

const todayIso = () => new Date().toLocaleDateString('en-CA')
const pretty = (iso) => String(iso || '').split('-').reverse().join('/')

const monthEnd = (month) => {
  const [year, index] = month.split('-').map(Number)
  const last = new Date(Date.UTC(year, index, 0)).getUTCDate()
  return `${month}-${String(last).padStart(2, '0')}`
}

const COLUMNS = [
  'Sl. no.',
  'Class',
  'Roll no',
  'Student',
  'Days on ER',
  'Served',
  'Did not turn up',
  'Not marked',
  'Last date',
]

export default function ExtraClassReport() {
  const today = todayIso()
  const [period, setPeriod] = useState('daily')
  const [day, setDay] = useState(today)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [year, setYear] = useState(today.slice(0, 4))
  const [grade, setGrade] = useState('ALL')
  const [section, setSection] = useState('ALL')
  const [sections, setSections] = useState({ PU1: [], PU2: [] })
  const [data, setData] = useState(null)
  const [loadedKey, setLoadedKey] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .publicSections()
      .then((payload) => setSections(payload.grades || { PU1: [], PU2: [] }))
      .catch(() => setSections({ PU1: [], PU2: [] }))
  }, [])

  const range = useMemo(() => {
    if (period === 'daily') return { from: day, to: day }
    if (period === 'monthly') return { from: `${month}-01`, to: monthEnd(month) }
    return { from: `${year}-01-01`, to: `${year}-12-31` }
  }, [period, day, month, year])

  const requestKey = `${range.from}:${range.to}:${grade}:${section}`
  const loading = loadedKey !== requestKey

  useEffect(() => {
    let alive = true
    api
      .extraClassReport({ ...range, grade, section })
      .then((payload) => {
        if (!alive) return
        setData(payload)
        setError('')
      })
      .catch((err) => {
        if (alive) setError(err.message)
      })
      .finally(() => {
        if (alive) setLoadedKey(requestKey)
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey])

  const rows = data?.rows || []
  const summary = data?.summary || {
    students: 0,
    days: 0,
    served: 0,
    missed: 0,
    notMarked: 0,
    servedStudents: 0,
  }

  const scope =
    grade === 'ALL'
      ? 'All grades · all sections'
      : `${grade === 'PU1' ? '11' : '12'}${section === 'ALL' ? ' · all sections' : section}`

  const periodLabel =
    period === 'daily'
      ? `Daily report · ${pretty(range.from)}`
      : period === 'monthly'
        ? `Monthly report · ${month.split('-').reverse().join('/')}`
        : `Yearly report · ${year}`

  const download = () => {
    downloadTablePdf({
      filename: `extra-class-${period}-${range.from}-to-${range.to}.pdf`,
      title: 'ER report',
      subtitle: [
        periodLabel,
        `${scope}  ·  ${pretty(range.from)} to ${pretty(range.to)}`,
        `${summary.students} student(s) acknowledged  ·  ${summary.served} ER served  ·  ` +
          `${summary.missed} not turned up  ·  ${summary.notMarked} awaiting a mark`,
        `Generated on ${pretty(todayIso())}`,
      ],
      columns: COLUMNS,
      rows: rows.map((row, index) => [
        index + 1,
        row.classLabel,
        row.rollNo,
        row.name,
        row.days,
        row.served,
        row.missed,
        row.notMarked ? 'Not marked' : 'Marked',
        pretty(row.lastDate),
      ]),
    })
  }

  const sectionOptions = grade === 'ALL' ? [] : sections[grade] || []

  return (
    <div className="ecr">
      <section className="ecr-bar">
        <div className="pills" role="group" aria-label="Report period">
          {PERIODS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`pill${period === item.id ? ' is-active' : ''}`}
              onClick={() => setPeriod(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {period === 'daily' ? (
          <label className="ecr-field">
            <span>Date</span>
            <input
              className="date-input"
              type="date"
              value={day}
              max={todayIso()}
              onChange={(event) => setDay(event.target.value || todayIso())}
            />
          </label>
        ) : period === 'monthly' ? (
          <label className="ecr-field">
            <span>Month</span>
            <input
              className="date-input"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value || today.slice(0, 7))}
            />
          </label>
        ) : (
          <label className="ecr-field">
            <span>Year</span>
            <input
              className="date-input"
              type="number"
              min="2020"
              max="2100"
              value={year}
              onChange={(event) => setYear(event.target.value || today.slice(0, 4))}
            />
          </label>
        )}

        <label className="ecr-field">
          <span>Grade</span>
          <select
            className="section-select"
            value={grade}
            onChange={(event) => {
              setGrade(event.target.value)
              setSection('ALL')
            }}
          >
            <option value="ALL">All grades</option>
            <option value="PU1">11</option>
            <option value="PU2">12</option>
          </select>
        </label>

        <label className="ecr-field">
          <span>Section</span>
          <select
            className="section-select"
            value={section}
            disabled={grade === 'ALL'}
            onChange={(event) => setSection(event.target.value)}
          >
            <option value="ALL">All sections</option>
            {sectionOptions.map((item) => (
              <option key={item.section} value={item.section}>
                {grade === 'PU1' ? '11' : '12'}
                {item.section}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="ghost-button"
          onClick={download}
          disabled={loading || rows.length === 0}
        >
          Download PDF
        </button>
      </section>

      {error ? <div className="banner">{error}</div> : null}

      <section className="ecr-stats">
        {[
          { label: 'Students acknowledged', value: summary.students },
          { label: 'ER days', value: summary.days },
          { label: 'ER served', value: summary.served, tone: 'is-ok' },
          { label: 'Did not turn up', value: summary.missed, tone: 'is-alert' },
          { label: 'Awaiting a mark', value: summary.notMarked },
        ].map((item) => (
          <div key={item.label} className="ecr-stat">
            <span>{item.label}</span>
            <strong className={item.tone || ''}>{item.value}</strong>
          </div>
        ))}
      </section>

      <section className="ecr-sheet">
        <div className="ecr-sheet-head">
          <div>
            <h2>Extra class served</h2>
            <p>
              {periodLabel} · {scope} · {pretty(range.from)} to {pretty(range.to)}
            </p>
          </div>
          <span className="ecr-meta">
            {loading ? 'Loading…' : `${rows.length} student${rows.length === 1 ? '' : 's'}`}
          </span>
        </div>

        <div className="ecr-scroll">
          <table className="ecr-table">
            <thead>
              <tr>
                {COLUMNS.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td className="ecr-empty" colSpan={COLUMNS.length}>
                    No acknowledged exit restrictions in this period.
                  </td>
                </tr>
              ) : (
                rows.map((row, index) => (
                  <tr key={row.rollNo}>
                    <td className="ecr-no">{index + 1}</td>
                    <td>{row.classLabel}</td>
                    <td className="ecr-roll">{row.rollNo}</td>
                    <td>{row.name}</td>
                    <td>{row.days}</td>
                    <td>
                      <span className={`ecr-chip${row.served ? ' is-ok' : ''}`}>{row.served}</span>
                    </td>
                    <td>
                      <span className={`ecr-chip${row.missed ? ' is-alert' : ''}`}>
                        {row.missed}
                      </span>
                    </td>
                    <td>
                      <span className={`ecr-chip${row.notMarked ? ' is-alert' : ' is-ok'}`}>
                        {row.notMarked ? 'Not marked' : 'Marked'}
                      </span>
                    </td>
                    <td>{pretty(row.lastDate)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
