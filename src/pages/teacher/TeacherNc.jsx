import { useState } from 'react'
import { api } from '../../lib/api.js'

// The class teacher owns the section's daily NC count and its NE update, and
// forgives an NC without changing the attendance mark. The two live apart: the
// count is one row for the section, the reductions are per student.
export default function TeacherNc({ data, grade, section, date, busy, run }) {
  const [qty, setQty] = useState({})
  const [localError, setLocalError] = useState('')
  // The section's daily NC count and its NE update are what the admin and
  // super admin sheets read, so the class teacher enters them here. The draft
  // belongs to the values it was typed against, so a reload of the day or of a
  // saved count starts from what the server sent.
  const loadedKey = `${data.date}:${data.nc.count}:${data.nc.updatedInNe}`
  const [draft, setDraft] = useState({ key: '', count: '', updatedInNe: false })
  const [countError, setCountError] = useState('')
  const savedCount = data.nc.count === null || data.nc.count === undefined ? '' : String(data.nc.count)
  const count = draft.key === loadedKey ? draft.count : savedCount
  const updatedInNe = draft.key === loadedKey ? draft.updatedInNe : Boolean(data.nc.updatedInNe)
  const setCount = (value) => setDraft({ key: loadedKey, count: value, updatedInNe })
  const setUpdatedInNe = (value) => setDraft({ key: loadedKey, count, updatedInNe: value })

  const saveCount = async () => {
    if (count.trim() === '' || !Number.isFinite(Number(count)) || Number(count) < 0) {
      setCountError('Enter the NC count for the class, or 0 when there is none.')
      return
    }
    setCountError('')
    await run(
      'nc-count',
      () =>
        api.teacherNc({
          grade,
          section,
          date,
          count: Math.round(Number(count)),
          updatedInNe,
        }),
      `NC count saved for ${data.label}${updatedInNe ? ' and marked updated in NE.' : '.'}`
    )
  }

  const ncStudents = Array.isArray(data.nc.students)
    ? data.nc.students
    : (data.attendance?.rows || []).filter((row) => row.ncFlag)

  const reduce = (student) => {
    const max = Number(student.ncCount) || 1
    const count = Math.round(Number(qty[student.rollNo] || 1))
    if (!Number.isFinite(count) || count < 1 || count > max) {
      setLocalError(
        `Enter between 1 and ${max} NC${max === 1 ? '' : 's'} for ${student.name}.`
      )
      return
    }
    setLocalError('')
    return run(
      `nc-${student.rollNo}`,
      () =>
        api.teacherNcReduce({ grade, section, date, rollNo: student.rollNo, count }),
      `${count} NC${count === 1 ? '' : 's'} reduced for ${student.name}.`
    )
  }

  return (
    <>
    <section className="t-card">
      <div className="t-card-head">
        <h2>Daily NC sheet</h2>
        <span className={`t-count${data.nc.updatedInNe ? ' is-ok' : ' is-alert'}`}>
          {data.nc.updatedInNe ? 'NE updated' : 'NE pending'}
        </span>
      </div>
      <div className="t-body">
        <p className="t-row-sub">
          The count the coordinator’s sheet shows for this section, and whether it has
          been entered in NE.
        </p>
        <div className="t-inline">
          <label className="t-row-sub" htmlFor="nc-daily-count">
            NC count
          </label>
          <input
            id="nc-daily-count"
            className="form-input nc-input"
            type="number"
            min="0"
            step="1"
            aria-label="Daily NC count"
            value={count}
            placeholder="0"
            disabled={busy === 'nc-count'}
            onChange={(event) => setCount(event.target.value)}
          />
          <label className="t-row-sub t-check">
            <input
              type="checkbox"
              checked={updatedInNe}
              disabled={busy === 'nc-count'}
              onChange={(event) => setUpdatedInNe(event.target.checked)}
            />
            Updated in NE
          </label>
          <button
            type="button"
            className="tap"
            disabled={busy === 'nc-count'}
            onClick={saveCount}
          >
            {busy === 'nc-count' ? 'Saving…' : 'Save count'}
          </button>
        </div>
        {countError ? (
          <p className="t-row-sub is-alert" role="alert">
            {countError}
          </p>
        ) : null}
      </div>
    </section>

    <section className="t-card">
      <div className="t-card-head">
        <h2>Students with an NC</h2>
        <span className={`t-count${ncStudents.length ? ' is-alert' : ' is-ok'}`}>
          {ncStudents.length}
        </span>
      </div>
      <div className="t-body">
        {localError ? <p className="t-row-sub is-alert">{localError}</p> : null}
        {ncStudents.length === 0 ? (
          <p className="t-row-sub">No student carries an NC.</p>
        ) : (
          <ul className="nc-students">
            {ncStudents.map((student) => {
              const max = Number(student.ncCount) || 1
              return (
                <li key={student.rollNo}>
                  <strong>{student.name}</strong>
                  <span className="nc-student-meta">
                    {student.rollNo} · {max} NC
                    {max === 1 ? '' : 's'} ·{' '}
                    {student.ncReason || 'Delayed arrival'}
                  </span>
                  <div className="nc-reduce">
                    <label className="t-row-sub" htmlFor={`nc-reduce-${student.rollNo}`}>
                      Reduce
                    </label>
                    <input
                      id={`nc-reduce-${student.rollNo}`}
                      className="nc-qty"
                      type="number"
                      min="1"
                      max={max}
                      step="1"
                      aria-label={`Reduce NCs for ${student.name}`}
                      value={qty[student.rollNo] ?? 1}
                      disabled={busy === `nc-${student.rollNo}`}
                      onChange={(event) =>
                        setQty((current) => ({
                          ...current,
                          [student.rollNo]: event.target.value,
                        }))
                      }
                    />
                    <span className="t-row-sub">of {max}</span>
                    <button
                      type="button"
                      className="tap is-quiet"
                      disabled={busy === `nc-${student.rollNo}`}
                      onClick={() => reduce(student)}
                    >
                      {busy === `nc-${student.rollNo}` ? 'Reducing…' : 'Reduce NC'}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
    </>
  )
}
