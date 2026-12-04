import { useRef, useState } from 'react'
import { parseExcelFile } from '../lib/excel.js'

// Bulk-fill the coordinator's daily sheets from the workbook. The file is read
// in the browser and only fills the editable sheets: nothing is written to the
// register until the coordinator reviews a sheet and saves it.

const EXIT_STATUSES = ['pending', 'acknowledged', 'absent', 'excused', 'resolved']

const norm = (key) => String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '')

const pick = (row, names) => {
  const keys = Object.keys(row || {})
  for (const name of names) {
    const key = keys.find((candidate) => norm(candidate) === norm(name))
    if (key && row[key] !== undefined && row[key] !== '') return String(row[key]).trim()
  }
  return ''
}

const ROLL_NAMES = ['roll no', 'rollno', 'roll number', 'rn', 'roll', 'usn', 'reg no', 'regno', 'reg']
const NAME_NAMES = ['name', 'student name', 'student']
const CLASS_NAMES = ['sec', 'class', 'section', 'std']
const REASON_NAMES = ['reason', 'restriction reason', 'remarks', 'remark', 'cause', 'exit reason']
const SUBJECT_NAMES = ['noc pending', 'pending subjects', 'subjects', 'noc', 'entry reason']

const rollOf = (value) => String(value || '').trim().toUpperCase().replace(/\s+/g, '')

// "11A", "11-A", "PU1 A" and the same split over two columns all resolve here.
const classPartsOf = (value) => {
  const text = String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-_/]+/g, '')
  const match = text.match(/^(?:PU)?(11|12)([A-Z]{1,2})$/) || text.match(/^(PU1|PU2)([A-Z]{1,2})$/)
  if (!match) return null
  const grade = /^PU2$|^12$/.test(match[1]) ? 'PU2' : 'PU1'
  return { grade, section: match[2] }
}

const truthy = (value) =>
  ['yes', 'y', 'true', '1', 'cc', 'updated'].includes(String(value || '').trim().toLowerCase())

// A sheet is recognised by its name first, then by the columns it carries.
const kindOf = (name, rows) => {
  const title = String(name || '').toLowerCase()
  if (/exit/.test(title)) return 'exit'
  if (/entry/.test(title)) return 'entry'
  if (/nc|digital/.test(title)) return 'nc'
  if (/bus/.test(title)) return 'bus'

  const columns = new Set(Object.keys(rows[0] || {}).map(norm))
  const has = (...names) => names.some((column) => columns.has(norm(column)))
  if (has('route', 'bus route', 'bus')) return 'bus'
  if (has('nc count', 'no of nc', 'students', 'nc')) return 'nc'
  if (has('noc pending', 'subjects', 'pending subjects') || has(...SUBJECT_NAMES)) return 'entry'
  if (has('reason', 'restriction reason', 'remarks') || has(...REASON_NAMES)) return 'exit'
  return null
}

const buildPreview = (data) => {
  const result = { fileName: data.fileName, exit: [], entry: [], nc: [], bus: [], seen: [] }

  for (const name of data.sheetNames) {
    const rows = data.sheets[name] || []
    const columns = data.columns?.[name] || Object.keys(rows[0] || {})
    result.seen.push({ name, columns })
    if (rows.length === 0) continue
    const kind = kindOf(name, rows)
    if (!kind) continue

    for (const row of rows) {
      if (kind === 'exit') {
        const rollNo = rollOf(pick(row, ROLL_NAMES))
        if (!rollNo) continue
        const status = pick(row, ['status']).toLowerCase()
        result.exit.push({
          rollNo,
          name: pick(row, NAME_NAMES),
          classLabel: pick(row, CLASS_NAMES),
          reason: pick(row, REASON_NAMES),
          status: EXIT_STATUSES.includes(status) ? status : 'pending',
        })
      } else if (kind === 'entry') {
        const rollNo = rollOf(pick(row, ROLL_NAMES))
        if (!rollNo) continue
        result.entry.push({
          rollNo,
          name: pick(row, NAME_NAMES),
          classLabel: pick(row, CLASS_NAMES),
          subjects: pick(row, SUBJECT_NAMES),
        })
      } else if (kind === 'nc') {
        const parts =
          classPartsOf(pick(row, CLASS_NAMES)) ||
          classPartsOf(`${pick(row, ['grade'])}${pick(row, ['section', 'sec'])}`) ||
          null
        if (!parts) continue
        const rawStudents = pick(row, ['students', 'roll nos', 'roll numbers', 'student roll nos'])
        result.nc.push({
          ...parts,
          count:
            Number(pick(row, ['nc count', 'no of nc', 'count', 'nc'])) || 0,
          students: rawStudents
            .split(/[\s,;]+/)
            .map((entry) => rollOf(entry))
            .filter(Boolean),
          updatedInNe: truthy(pick(row, ['updated in ne', 'ne', 'updated'])),
        })
      } else if (kind === 'bus') {
        const route = pick(row, ['route', 'bus route', 'bus']).toUpperCase()
        const arrivalTime = pick(row, ['arrival', 'arrival time', 'time', 'reached at'])
        if (!route || !arrivalTime) continue
        result.bus.push({ route, arrivalTime })
      }
    }
  }

  return result
}

const TOTAL_KEYS = ['exit', 'entry', 'nc', 'bus']
const LABEL = { exit: 'Exit restriction', entry: 'Entry restriction', nc: 'CC NC Digital', bus: 'Bus log' }

export default function ExcelBulkUpload({ onClose, onLoad }) {
  const inputRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(null)

  const total = preview ? TOTAL_KEYS.reduce((sum, key) => sum + preview[key].length, 0) : 0

  const choose = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      setError('Choose an Excel (.xlsx, .xls) or CSV file.')
      return
    }

    setBusy(true)
    setError('')
    setPreview(null)
    try {
      const data = await parseExcelFile(file)
      const parsed = buildPreview(data)
      if (TOTAL_KEYS.every((key) => parsed[key].length === 0)) {
        const seen = parsed.seen
          .map(({ name, columns }) =>
            columns.length ? `${name} (${columns.slice(0, 6).join(', ')})` : `${name} (empty)`
          )
          .join(' · ')
        throw new Error(
          `No rows were found. Sheets in ${file.name}: ${seen || 'none'}. ` +
            'Name a sheet Exit, Entry, CC NC or Bus, or keep a Roll No column.'
        )
      }
      setPreview(parsed)
    } catch (err) {
      setError(err.message || 'That file could not be read.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="de-modal" role="presentation" onClick={onClose}>
      <div
        className="de-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Upload Excel"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="de-dialog-head">
          <h3>Upload Excel</h3>
          <button type="button" className="de-dialog-close" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>

        <p className="de-dialog-sub">
          Pick the day’s workbook or a CSV. Its Exit, Entry, CC NC and Bus sheets fill the matching
          tabs here; review them and press each sheet’s Save button to write the day. Heading rows
          above a sheet’s column titles are skipped.
        </p>

        <div className="de-dialog-actions">
          <button
            type="button"
            className="de-btn is-primary"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {busy ? 'Reading…' : preview ? 'Choose another file' : 'Choose Excel file'}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            hidden
            onChange={choose}
          />
        </div>

        {error ? <p className="de-dialog-sub is-alert">{error}</p> : null}

        {preview ? (
          <>
            <ul className="de-repeat-list">
              {TOTAL_KEYS.map((key) => (
                <li key={key}>
                  <strong>{LABEL[key]}</strong>
                  <span className="de-repeat-meta">
                    {preview[key].length
                      ? `${preview[key].length} row${preview[key].length === 1 ? '' : 's'} found`
                      : 'No rows in this file'}
                  </span>
                  {preview[key].length ? (
                    <span className="de-repeat-meta">
                      {preview[key]
                        .slice(0, 3)
                        .map((row) =>
                          key === 'nc'
                            ? `${row.grade === 'PU1' ? '11' : '12'}${row.section} · ${row.count} NC`
                            : key === 'bus'
                              ? `${row.route} · ${row.arrivalTime}`
                              : `${row.rollNo}${row.reason || row.subjects ? ` · ${row.reason || row.subjects}` : ''}`
                        )
                        .join(' · ')}
                      {preview[key].length > 3 ? ' …' : ''}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>

            <div className="de-dialog-actions">
              <button
                type="button"
                className="de-btn is-primary"
                disabled={busy || total === 0}
                onClick={() => onLoad(preview, true)}
                title="Write every sheet of the day now"
              >
                Upload and save {total} row{total === 1 ? '' : 's'}
              </button>
              <button
                type="button"
                className="de-btn"
                disabled={busy || total === 0}
                onClick={() => onLoad(preview, false)}
              >
                Load into the sheets to review
              </button>
              <button type="button" className="de-btn" onClick={onClose}>
                Cancel
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}
