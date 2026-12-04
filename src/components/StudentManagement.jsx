import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { ExcelSheet } from './ExcelSheet.jsx'
import { parseExcelFile, parsePastedExcelText } from '../lib/excel.js'
import '../studentmanagement.css'

const PAGE_SIZE = 40
const GRADE_LABEL = { PU1: '11', PU2: '12' }

const classLabel = (student) => `${GRADE_LABEL[student.grade] || ''}${student.section || ''}`

const normalizeKey = (key = '') => String(key).toLowerCase().replace(/[^a-z0-9]/g, '')

// Excel stores a roll such as 25E201 as the number 2.5e+202 and leaks a leading
// apostrophe into text cells, so uploaded sheets are repaired the same way the
// roster import does.
const fixRoll = (value) => {
  let roll = String(value ?? '')
    .trim()
    .replace(/['’`"\s]/g, '')
    .toUpperCase()
  const scientific = roll.match(/^(\d)\.(\d+)E\+(\d+)$/)
  if (scientific) {
    const [, whole, decimals, exponent] = scientific
    roll = `${whole}${decimals}E${Number(exponent) - decimals.length}`
  }
  return roll
}

const valueFor = (row, names) => {
  const keys = Object.keys(row)
  for (const name of names) {
    const found = keys.find((key) => normalizeKey(key) === normalizeKey(name))
    if (found && String(row[found] ?? '').trim() !== '') return String(row[found]).trim()
  }
  return ''
}

const mapRosterRow = (raw) => {
  const rollNo = fixRoll(valueFor(raw, ['roll no', 'rollno', 'roll number', 'roll', 'rn']))
  const name = String(valueFor(raw, ['student name', 'student', 'name']))
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
  let section = String(valueFor(raw, ['section', 'sec', 'class']))
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
  let grade = String(valueFor(raw, ['grade', 'pu', 'standard']))
    .trim()
    .toUpperCase()
  if (section.startsWith('11')) {
    grade = 'PU1'
    section = section.slice(2)
  } else if (section.startsWith('12')) {
    grade = 'PU2'
    section = section.slice(2)
  }
  if (grade !== 'PU1' && grade !== 'PU2') {
    grade = /^2[45]/.test(rollNo) ? 'PU2' : 'PU1'
  }
  const busRoute = String(valueFor(raw, ['bus route', 'bus', 'route']))
    .trim()
    .toUpperCase()

  return { rollNo, name, grade, section, busRoute: busRoute || null }
}

const isUsable = (row) =>
  row.rollNo.length >= 3 && /^[A-Z0-9]+$/.test(row.rollNo) && row.name.length >= 2 && row.section

const dedupeRows = (rows) => {
  const seen = new Set()
  const unique = []
  let duplicates = 0
  for (const row of rows) {
    if (seen.has(row.rollNo)) {
      duplicates += 1
      continue
    }
    seen.add(row.rollNo)
    unique.push(row)
  }
  return { unique, duplicates }
}

export default function StudentManagement() {
  const [sections, setSections] = useState({ PU1: [], PU2: [] })
  const [routes, setRoutes] = useState([])
  const [optionsError, setOptionsError] = useState('')

  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [grade, setGrade] = useState('ALL')
  const [section, setSection] = useState('ALL')
  const [offset, setOffset] = useState(0)
  const [version, setVersion] = useState(0)

  // One state object keeps the latest settled request, so the loading flag is
  // derived instead of being set from inside an effect.
  const [roster, setRoster] = useState({ key: '', data: null, error: '' })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [form, setForm] = useState({
    rollNo: '',
    name: '',
    grade: 'PU1',
    section: '',
    busRoute: '',
  })
  const [formError, setFormError] = useState('')
  const [addBusy, setAddBusy] = useState(false)

  const [confirmRoll, setConfirmRoll] = useState('')
  const [deleteBusy, setDeleteBusy] = useState('')

  const [bulkMode, setBulkMode] = useState('file')
  const [pastedText, setPastedText] = useState('')
  const [bulkRows, setBulkRows] = useState([])
  const [bulkSkipped, setBulkSkipped] = useState({ invalid: 0, duplicates: 0 })
  const [bulkError, setBulkError] = useState('')
  const [bulkNotice, setBulkNotice] = useState('')
  const [bulkFailures, setBulkFailures] = useState([])
  const [bulkBusy, setBulkBusy] = useState(false)
  const fileRef = useRef(null)

  // Class pickers and bus routes change rarely; read them once.
  useEffect(() => {
    let alive = true
    Promise.all([api.publicSections(), api.transportRoutes()])
      .then(([summary, routeData]) => {
        if (!alive) return
        setSections({
          PU1: summary.grades?.PU1 || [],
          PU2: summary.grades?.PU2 || [],
        })
        setRoutes(routeData.routes || [])
      })
      .catch((err) => {
        if (alive) setOptionsError(err.message)
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(query.trim())
      setOffset(0)
    }, 300)
    return () => clearTimeout(timer)
  }, [query])

  const requestKey = `${search}|${grade}|${section}|${offset}|${version}`

  useEffect(() => {
    let alive = true
    const key = `${search}|${grade}|${section}|${offset}|${version}`
    api
      .rosterStudents({ q: search, grade, section, limit: PAGE_SIZE, offset })
      .then((payload) => {
        if (alive) setRoster({ key, data: payload, error: '' })
      })
      .catch((err) => {
        if (alive) setRoster((current) => ({ ...current, key, error: err.message }))
      })
    return () => {
      alive = false
    }
  }, [search, grade, section, offset, version])

  const data = roster.data
  const loading = roster.key !== requestKey

  const classOptions = []
  for (const level of ['PU1', 'PU2']) {
    for (const row of sections[level] || []) {
      classOptions.push({
        grade: level,
        section: row.section,
        label: `${GRADE_LABEL[level]}${row.section}`,
        count: row.count,
      })
    }
  }

  const sectionOptions = [...new Set(classOptions.map((option) => option.section))].sort()

  const counts = data?.counts || {}
  const totalRoster = (counts.PU1 || 0) + (counts.PU2 || 0)
  const sectionCount =
    data?.sections || (sections.PU1?.length || 0) + (sections.PU2?.length || 0)

  const refresh = () => setVersion((value) => value + 1)

  const addStudent = async (event) => {
    event.preventDefault()
    const rollNo = fixRoll(form.rollNo)
    const name = form.name.replace(/\s+/g, ' ').trim()
    if (rollNo.length < 3 || !/^[A-Z0-9]+$/.test(rollNo)) {
      setFormError('Enter the roll number as printed on the roster, e.g. 26A101.')
      return
    }
    if (name.length < 2) {
      setFormError('Enter the student name.')
      return
    }
    if (!form.grade || !form.section) {
      setFormError('Pick the class this student belongs to.')
      return
    }

    setAddBusy(true)
    setFormError('')
    setError('')
    setNotice('')
    try {
      await api.addStudent({
        rollNo,
        name,
        grade: form.grade,
        section: form.section,
        busRoute: form.busRoute || null,
      })
      setNotice(`${rollNo} · ${name} added to ${GRADE_LABEL[form.grade]}${form.section}.`)
      setForm({ rollNo: '', name: '', grade: form.grade, section: form.section, busRoute: '' })
      refresh()
    } catch (err) {
      setFormError(err.message)
    } finally {
      setAddBusy(false)
    }
  }

  const removeStudent = async (student) => {
    setDeleteBusy(student.rollNo)
    setError('')
    setNotice('')
    try {
      const result = await api.deleteStudent(student.rollNo)
      setNotice(
        `${student.rollNo} · ${student.name} removed from the roster${
          result.rows ? ` along with ${result.rows} dated row${result.rows === 1 ? '' : 's'}` : ''
        }.`
      )
      setConfirmRoll('')
      if (data?.rows.length === 1 && offset > 0) setOffset(Math.max(0, offset - PAGE_SIZE))
      else refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setDeleteBusy('')
    }
  }

  const applyBulkRows = (mapped) => {
    const usable = mapped.filter(isUsable)
    const { unique, duplicates } = dedupeRows(usable)
    setBulkRows(unique)
    setBulkSkipped({ invalid: mapped.length - usable.length, duplicates })
    setBulkNotice(
      unique.length
        ? `Parsed ${unique.length} student row${unique.length === 1 ? '' : 's'}. Review the preview, then import.`
        : ''
    )
  }

  const handleFile = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    setBulkRows([])
    setBulkError('')
    setBulkNotice('')
    setBulkFailures([])
    try {
      const workbook = await parseExcelFile(file)
      const mapped = []
      for (const sheetName of workbook.sheetNames) {
        for (const raw of workbook.sheets[sheetName] || []) {
          mapped.push(mapRosterRow(raw))
        }
      }
      if (mapped.length === 0) {
        setBulkError('No student rows found in that file. Check the sheet has Roll No and Name columns.')
        return
      }
      applyBulkRows(mapped)
    } catch (err) {
      setBulkError(err.message)
    }
  }

  const parsePasted = () => {
    setBulkError('')
    setBulkNotice('')
    setBulkRows([])
    setBulkFailures([])
    const grid = parsePastedExcelText(pastedText)
    if (grid.length < 2) {
      setBulkError('Paste a header row and at least one student row.')
      return
    }
    const keys = grid[0].map((cell, index) => {
      const label = String(cell || '').trim()
      return label ? `${label}` : `Column ${index + 1}`
    })
    const mapped = grid.slice(1).map((cells) =>
      mapRosterRow(Object.fromEntries(keys.map((key, index) => [key, cells[index] ?? ''])))
    )
    applyBulkRows(mapped)
  }

  const importBulk = async () => {
    if (bulkRows.length === 0) return
    setBulkBusy(true)
    setBulkError('')
    setBulkNotice('')
    setBulkFailures([])
    try {
      const result = await api.bulkStudents({ rows: bulkRows })
      setBulkNotice(
        `Imported or updated ${result.count} of ${result.total} student${
          result.total === 1 ? '' : 's'
        }.`
      )
      setBulkFailures(result.errors || [])
      setBulkRows([])
      if (fileRef.current) fileRef.current.value = ''
      setPastedText('')
      refresh()
    } catch (err) {
      setBulkError(err.message)
    } finally {
      setBulkBusy(false)
    }
  }

  const from = data && data.total > 0 ? data.offset + 1 : 0
  const to = data ? Math.min(data.offset + data.rows.length, data.total) : 0
  const canPrev = (data?.offset || 0) > 0
  const canNext = data ? data.offset + data.rows.length < data.total : false

  const pager = (
    <div className="sm-pager" role="group" aria-label="Roster pages">
      <span>
        {loading ? 'Loading roster…' : `Showing ${from}–${to} of ${data?.total || 0}`}
      </span>
      <button
        type="button"
        className="tap is-quiet"
        disabled={!canPrev || loading}
        onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
      >
        Previous
      </button>
      <button
        type="button"
        className="tap is-quiet"
        disabled={!canNext || loading}
        onClick={() => setOffset(offset + PAGE_SIZE)}
      >
        Next
      </button>
    </div>
  )

  return (
    <div className="sm-wrap">
      {error || roster.error ? (
        <div className="banner" role="alert">
          {error || roster.error}
        </div>
      ) : null}
      {optionsError ? (
        <div className="banner" role="alert">
          {optionsError}
        </div>
      ) : null}
      {notice ? (
        <p className="action-notice" role="status">
          {notice}
        </p>
      ) : null}

      <section className="sm-stats" aria-label="Roster summary">
        <div className="sm-stat">
          <span>Total students</span>
          <strong>{totalRoster.toLocaleString()}</strong>
          <em>on the master roster</em>
        </div>
        <div className="sm-stat">
          <span>PU1 · Grade 11</span>
          <strong>{(counts.PU1 || 0).toLocaleString()}</strong>
          <em>{sections.PU1?.length || 0} classes</em>
        </div>
        <div className="sm-stat">
          <span>PU2 · Grade 12</span>
          <strong>{(counts.PU2 || 0).toLocaleString()}</strong>
          <em>{sections.PU2?.length || 0} classes</em>
        </div>
        <div className="sm-stat">
          <span>Classes</span>
          <strong>{sectionCount}</strong>
          <em>sections with students</em>
        </div>
      </section>

      <section className="sm-card">
        <header className="sm-card-head">
          <div>
            <h2>Add a student</h2>
            <p>
              A new roll number is written to the master roster and to today’s register, so the
              class teacher and class leader see it straight away.
            </p>
          </div>
        </header>

        <form className="sm-form" onSubmit={addStudent}>
          <label className="sm-field">
            <span>Roll number</span>
            <input
              className="input"
              type="text"
              maxLength={20}
              placeholder="26A101"
              value={form.rollNo}
              onChange={(event) => setForm({ ...form, rollNo: event.target.value })}
            />
          </label>
          <label className="sm-field sm-field-wide">
            <span>Student name</span>
            <input
              className="input"
              type="text"
              maxLength={80}
              placeholder="Name as on the admission sheet"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </label>
          <label className="sm-field">
            <span>Class</span>
            <select
              className="input"
              value={form.grade && form.section ? `${form.grade}:${form.section}` : ''}
              onChange={(event) => {
                const [nextGrade, nextSection] = event.target.value.split(':')
                setForm({ ...form, grade: nextGrade || 'PU1', section: nextSection || '' })
              }}
            >
              <option value="">Pick a class</option>
              {classOptions.map((option) => (
                <option key={`${option.grade}:${option.section}`} value={`${option.grade}:${option.section}`}>
                  {option.label}
                  {option.count ? ` · ${option.count}` : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="sm-field">
            <span>Bus route</span>
            <select
              className="input"
              value={form.busRoute}
              onChange={(event) => setForm({ ...form, busRoute: event.target.value })}
            >
              <option value="">No bus</option>
              {routes.map((route) => (
                <option key={route.route} value={route.route}>
                  {route.route}
                </option>
              ))}
            </select>
          </label>
          <div className="sm-form-action">
            <button type="submit" className="tap" disabled={addBusy}>
              {addBusy ? 'Adding…' : 'Add student'}
            </button>
          </div>
        </form>
        {formError ? (
          <p className="sm-error" role="alert">
            {formError}
          </p>
        ) : null}
      </section>

      <section className="sm-card">
        <header className="sm-card-head">
          <div>
            <h2>Bulk upload</h2>
            <p>
              Upload the admission workbook (every sheet is read) or paste rows copied from Excel.
              Existing roll numbers are updated, new ones are added.
            </p>
          </div>
          <div className="sm-tabs" role="tablist" aria-label="Bulk upload source">
            <button
              type="button"
              role="tab"
              aria-selected={bulkMode === 'file'}
              className={`sm-tab${bulkMode === 'file' ? ' is-active' : ''}`}
              onClick={() => setBulkMode('file')}
            >
              Upload file
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={bulkMode === 'paste'}
              className={`sm-tab${bulkMode === 'paste' ? ' is-active' : ''}`}
              onClick={() => setBulkMode('paste')}
            >
              Paste rows
            </button>
          </div>
        </header>

        {bulkMode === 'file' ? (
          <div className="sm-bulk">
            <input
              ref={fileRef}
              className="input sm-file"
              type="file"
              accept=".xlsx,.xls,.csv"
              aria-label="Roster workbook"
              onChange={handleFile}
            />
            <p className="sm-hint">
              Columns read: Roll No, Student name, Section or Class (11A / 12SA), Grade, Bus
              route. A sheet without a class column falls back to the roll number’s batch.
            </p>
          </div>
        ) : (
          <div className="sm-bulk">
            <textarea
              className="input sm-paste"
              rows={5}
              placeholder={'Roll No\tStudent\tSection\n26A101\tAARNAV GIRISH\t11A'}
              aria-label="Pasted roster rows"
              value={pastedText}
              onChange={(event) => setPastedText(event.target.value)}
            />
            <button type="button" className="tap is-quiet" onClick={parsePasted}>
              Parse rows
            </button>
          </div>
        )}

        {bulkError ? (
          <p className="sm-error" role="alert">
            {bulkError}
          </p>
        ) : null}
        {bulkNotice ? (
          <p className="action-notice" role="status">
            {bulkNotice}
          </p>
        ) : null}
        {bulkSkipped.invalid || bulkSkipped.duplicates ? (
          <p className="sm-hint">
            Skipped {bulkSkipped.invalid} incomplete row
            {bulkSkipped.invalid === 1 ? '' : 's'}
            {bulkSkipped.duplicates
              ? ` and ${bulkSkipped.duplicates} duplicate roll number${
                  bulkSkipped.duplicates === 1 ? '' : 's'
                }`
              : ''}
            .
          </p>
        ) : null}

        {bulkRows.length > 0 ? (
          <div className="sm-preview">
            <table className="sm-preview-table">
              <thead>
                <tr>
                  <th>Roll no.</th>
                  <th>Student</th>
                  <th>Class</th>
                  <th>Bus route</th>
                </tr>
              </thead>
              <tbody>
                {bulkRows.slice(0, 6).map((row) => (
                  <tr key={row.rollNo}>
                    <td>{row.rollNo}</td>
                    <td>{row.name}</td>
                    <td>
                      {GRADE_LABEL[row.grade]}
                      {row.section}
                    </td>
                    <td>{row.busRoute || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {bulkRows.length > 6 ? (
              <p className="sm-hint">…and {bulkRows.length - 6} more.</p>
            ) : null}
            <button type="button" className="tap" disabled={bulkBusy} onClick={importBulk}>
              {bulkBusy ? 'Importing…' : `Import ${bulkRows.length} student${bulkRows.length === 1 ? '' : 's'}`}
            </button>
          </div>
        ) : null}

        {bulkFailures.length > 0 ? (
          <ul className="sm-failures" role="alert">
            {bulkFailures.slice(0, 5).map((failure) => (
              <li key={`${failure.rollNo}-${failure.error}`}>
                {failure.rollNo}: {failure.error}
              </li>
            ))}
            {bulkFailures.length > 5 ? <li>…and {bulkFailures.length - 5} more.</li> : null}
          </ul>
        ) : null}
      </section>

      <section className="sm-filters" aria-label="Roster filters">
        <div className="search-wrap">
          <input
            className="search-input"
            type="search"
            placeholder="Search roll number or name…"
            aria-label="Search roll number or name"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="pills" role="group" aria-label="Grade filter">
          {[
            { id: 'ALL', label: 'All' },
            { id: 'PU1', label: 'PU1' },
            { id: 'PU2', label: 'PU2' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              className={`pill${grade === item.id ? ' is-active' : ''}`}
              onClick={() => {
                setGrade(item.id)
                setSection('ALL')
                setOffset(0)
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
        <select
          className="input sm-section-filter"
          aria-label="Section filter"
          value={section}
          onChange={(event) => {
            setSection(event.target.value)
            setOffset(0)
          }}
        >
          <option value="ALL">All sections</option>
          {sectionOptions.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        {(search || grade !== 'ALL' || section !== 'ALL') && (
          <button
            type="button"
            className="tap is-quiet"
            onClick={() => {
              setQuery('')
              setSearch('')
              setGrade('ALL')
              setSection('ALL')
              setOffset(0)
            }}
          >
            Clear filters
          </button>
        )}
      </section>

      <ExcelSheet
        title="Master roster"
        meta={
          data
            ? `${data.total.toLocaleString()} student${data.total === 1 ? '' : 's'}${
                search || grade !== 'ALL' || section !== 'ALL' ? ' matching' : ''
              }`
            : 'Loading roster'
        }
        note="Deleting a student removes their master record and every dated register row. Historic messages and notes are kept."
        toolbar={pager}
        columns={['Sl. no.', 'Roll no.', 'Student', 'Class', 'Bus route', '']}
      >
        {!data || (loading && data.rows.length === 0) ? (
          <tr>
            <td className="xls-empty" colSpan={6}>
              Loading students…
            </td>
          </tr>
        ) : data.rows.length === 0 ? (
          <tr>
            <td className="xls-empty" colSpan={6}>
              No students match these filters.
            </td>
          </tr>
        ) : (
          data.rows.map((student, index) => (
            <tr key={student.rollNo} className="xls-row">
              <td className="xls-no">{from + index}</td>
              <td className="xls-route">{student.rollNo}</td>
              <td>{student.name}</td>
              <td>{classLabel(student)}</td>
              <td>{student.busRoute || '—'}</td>
              <td className="xls-actions">
                {confirmRoll === student.rollNo ? (
                  <span className="sm-confirm">
                    <button
                      type="button"
                      className="tap sm-danger"
                      disabled={deleteBusy === student.rollNo}
                      onClick={() => removeStudent(student)}
                    >
                      {deleteBusy === student.rollNo ? 'Deleting…' : 'Confirm delete'}
                    </button>
                    <button
                      type="button"
                      className="tap is-quiet"
                      onClick={() => setConfirmRoll('')}
                    >
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="tap is-quiet"
                    onClick={() => setConfirmRoll(student.rollNo)}
                  >
                    Delete
                  </button>
                )}
              </td>
            </tr>
          ))
        )}
      </ExcelSheet>
    </div>
  )
}
