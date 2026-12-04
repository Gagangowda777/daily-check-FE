import { useState } from 'react'
import { api } from '../../lib/api.js'

// The NC count and the NE update live on the overview card; this screen lists
// the students who carry an NC on the chosen date, and lets the class teacher
// forgive an NC without changing the attendance mark.
export default function TeacherNc({ data, grade, section, date, busy, run, readOnly = false }) {
  const [qty, setQty] = useState({})
  const [localError, setLocalError] = useState('')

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
    <section className="t-card">
      <div className="t-card-head">
        <h2>Students with an NC on this date</h2>
        <span className={`t-count${ncStudents.length ? ' is-alert' : ' is-ok'}`}>
          {ncStudents.length}
        </span>
      </div>
      <div className="t-body">
        {localError ? <p className="t-row-sub is-alert">{localError}</p> : null}
        {ncStudents.length === 0 ? (
          <p className="t-row-sub">No student carries an NC on this date.</p>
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
                  {readOnly ? null : (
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
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
