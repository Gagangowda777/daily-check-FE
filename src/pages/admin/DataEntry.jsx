import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../../lib/api.js'
import { ExcelSheet } from '../../components/ExcelSheet.jsx'
import ExcelBulkUpload from '../../components/ExcelBulkUpload.jsx'
import StudentIdScan from '../../components/StudentIdScan.jsx'
import SectionMultiFilter from '../../components/SectionMultiFilter.jsx'
import '../../components/excel.css'
import '../../dataentry.css'

// The coordinator's data-entry screen. Each tab is one sheet of the daily-check
// workbook, with the same columns, so the day's data is typed once here and the
// register, gate and dashboards read it back.
const TABS = [
  { id: 'exit', label: '1. Exit Restriction' },
  { id: 'entry', label: '2. Entry Restriction' },
  { id: 'nc', label: '3. CC NC Digital' },
  { id: 'bus', label: '4. Bus Log' },
]

// Every section's data for the day has to be entered before this clock.
const ENTRY_DEADLINE = '10:30'

const istClockNow = () =>
  new Date().toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

const istToday = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

const toMinutes = (clock) => {
  const [hours, minutes] = String(clock || '').split(':').map(Number)
  return Number.isFinite(hours) && Number.isFinite(minutes) ? hours * 60 + minutes : null
}

const PU1_SECTIONS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P',
  'SA', 'SB', 'SC', 'SD', 'SE', 'SF', 'HA',
]
const PU2_SECTIONS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N',
  'SA', 'SB', 'SC', 'SD', 'SE', 'SF',
]

const classLabelOf = (grade, section) => `${grade === 'PU1' ? '11' : '12'}${section}`
// A manual row asks for the class first; its roll number is then picked from
// that class's roster instead of being typed.
const classKeyOf = (row) => {
  if (row.grade && row.section) return `${row.grade}:${row.section}`
  const match = String(row.classLabel || '').trim().toUpperCase().match(/^(11|12)([A-Z]{1,2})$/)
  return match ? `${match[1] === '11' ? 'PU1' : 'PU2'}:${match[2]}` : ''
}
const yearOfRow = (row) => classKeyOf(row).split(':')[0]
const CLASS_GROUPS = [
  { grade: 'PU1', sections: PU1_SECTIONS },
  { grade: 'PU2', sections: PU2_SECTIONS },
]
const SECTION_FILTER_OPTIONS = CLASS_GROUPS.flatMap((group) =>
  group.sections.map((section) => ({
    key: `${group.grade}:${section}`,
    grade: group.grade,
    label: classLabelOf(group.grade, section),
  }))
)
const prettyDate = (iso) => String(iso || '').split('-').reverse().join('/')
const parseRollNos = (value) =>
  [...new Set(
    (Array.isArray(value) ? value : String(value || '').split(/[\s,;]+/))
      .map((rollNo) => String(rollNo || '').trim().toUpperCase())
      .filter(Boolean)
  )]

const previousDayOf = (iso) => {
  const when = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(when.getTime())) return ''
  when.setUTCDate(when.getUTCDate() - 1)
  return when.toISOString().slice(0, 10)
}

// Arrival times are typed, not picked: "8:18", "08:18" and "0818" all become 08:18.
const normalizeTime = (raw) => {
  const match = String(raw || '')
    .trim()
    .match(/^(\d{1,4})[:.]?(\d{0,2})$/)
  if (!match) return ''
  let hours
  let minutes
  if (match[2] === '') {
    if (match[1].length !== 4) return ''
    hours = Number(match[1].slice(0, 2))
    minutes = Number(match[1].slice(2))
  } else {
    hours = Number(match[1])
    minutes = Number(match[2])
  }
  if (hours > 23 || minutes > 59) return ''
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}
// A scan frame around a line: the scanned card, not a camera or a barcode.
function ScanIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8" />
      <path d="M16 3h2.5A2.5 2.5 0 0 1 21 5.5V8" />
      <path d="M21 16v2.5a2.5 2.5 0 0 1-2.5 2.5H16" />
      <path d="M8 21H5.5A2.5 2.5 0 0 1 3 18.5V16" />
      <path d="M7 12h10" />
    </svg>
  )
}

// A cell picker for the sheet. The list is drawn in a portal, so it always
// opens below the field and is never clipped by the table's scroll box; the
// picked value keeps the cell's own colour while the list reads in black.
function SheetSelect({
  value,
  placeholder,
  groups,
  disabled = false,
  onChange,
  onOpen,
  className = '',
  wide = false,
}) {
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState(null)
  const buttonRef = useRef(null)

  const selected = groups
    .flatMap((group) => group.items)
    .find((item) => item.value === value)

  const openMenu = () => {
    if (disabled) return
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    const width = Math.max(rect.width, wide ? 300 : 210)
    const left = Math.min(rect.left, window.innerWidth - width - 8)
    const below = window.innerHeight - rect.bottom - 16
    setMenu({
      top: rect.bottom + 4,
      left: Math.max(8, left),
      width,
      maxHeight: Math.max(140, Math.min(320, below)),
    })
    setOpen(true)
    if (onOpen) onOpen()
  }

  useEffect(() => {
    if (!open) return undefined
    const close = () => setOpen(false)
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const onDown = (event) => {
      if (buttonRef.current?.contains(event.target)) return
      if (event.target.closest?.('.de-picker')) return
      setOpen(false)
    }
    // Scrolling inside the list is the list being read, not the page moving;
    // only a scroll outside it has to close the menu.
    const onScroll = (event) => {
      const target = event.target
      if (target instanceof Element && target.closest?.('.de-picker')) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open])

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`de-input de-pick ${className}`.trim()}
        onClick={() => (open ? setOpen(false) : openMenu())}
      >
        <span className={selected ? '' : 'is-placeholder'}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="de-pick-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && menu
        ? createPortal(
            <div
              className="de-picker"
              role="listbox"
              style={{
                top: menu.top,
                left: menu.left,
                width: menu.width,
                maxHeight: menu.maxHeight,
              }}
            >
              {groups.some((group) => group.items.length) ? (
                groups.map((group) =>
                  group.items.length ? (
                    <div key={group.label || 'all'}>
                      {group.label ? <p className="de-picker-label">{group.label}</p> : null}
                      {group.items.map((item) => (
                        <button
                          key={item.value}
                          type="button"
                          role="option"
                          aria-selected={item.value === value}
                          className={`de-picker-item${item.value === value ? ' is-selected' : ''}`}
                          onClick={() => {
                            setOpen(false)
                            onChange(item.value)
                          }}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  ) : null
                )
              ) : (
                <p className="de-picker-empty">No options</p>
              )}
            </div>,
            document.body
          )
        : null}
    </>
  )
}

const emptyExit = () => ({ key: `new-${Date.now()}-${Math.random()}`, rollNo: '', name: '', grade: '', section: '', classLabel: '', reason: '', status: 'pending', saved: false, manual: true })
const emptyEntry = () => ({ key: `new-${Date.now()}-${Math.random()}`, rollNo: '', name: '', grade: '', section: '', classLabel: '', subjects: '', saved: false, manual: true })

// Rows saved from this screen sit at the bottom of the sheet, matching the
// order of a workbook where new entries are added under the last line.
const savedRowsLast = (rows, rolls = []) => {
  if (!rolls.length) return rows
  const last = new Set(rolls)
  return [...rows.filter((row) => !last.has(row.rollNo)), ...rows.filter((row) => last.has(row.rollNo))]
}

export default function DataEntry({ date }) {
  const [tab, setTab] = useState('exit')
  // The 1PU / 2PU filter on the card's top edge: one year's sections at a time.
  const [year, setYear] = useState('ALL')
  const [selectedExitSections, setSelectedExitSections] = useState([])
  const [exitRows, setExitRows] = useState([])
  const [entryRows, setEntryRows] = useState([])
  const [ncValues, setNcValues] = useState({})
  const [activeNcSection, setActiveNcSection] = useState(null)
  const [ncRoster, setNcRoster] = useState([])
  const [ncRosterLoading, setNcRosterLoading] = useState(false)
  const [ncStudentQuery, setNcStudentQuery] = useState('')
  const [ncReduceQty, setNcReduceQty] = useState({})
  const [ncReducing, setNcReducing] = useState('')
  // Rosters for the roll-number dropdowns, by grade:section.
  const [rosters, setRosters] = useState({})
  const [rosterBusy, setRosterBusy] = useState({})
  const [uploadOpen, setUploadOpen] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
  const bulkSeq = useRef(0)
  const [buses, setBuses] = useState([])
  const [busTimes, setBusTimes] = useState({})
  const [busLoading, setBusLoading] = useState(false)
  const [removed, setRemoved] = useState({ exit: [], entry: [] })
  const [loadedKey, setLoadedKey] = useState('')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [dirty, setDirty] = useState(false)
  const [repeats, setRepeats] = useState(null)
  // A roll number typed twice on the same sheet asks before it is kept.
  const [duplicate, setDuplicate] = useState(null)
  // Exit restrictions carried over from the previous school day, and the extra
  // reason the coordinator types for each one. Closing the pop-up only hides it;
  // the list stays behind a button on the exit sheet for the rest of the day.
  const [carry, setCarry] = useState(null)
  const [carryOpen, setCarryOpen] = useState(false)
  const [carryNotes, setCarryNotes] = useState({})
  // Yesterday's students ticked in the pop-up to be put on today's sheet.
  const [carryPicks, setCarryPicks] = useState({})
  const [carryBusy, setCarryBusy] = useState(false)
  const skipDirty = useRef(true)
  const freshRolls = useRef({ exit: [], entry: [] })
  // The CC NC sheet as the server last reported it, by section, so a reload
  // after an NC action keeps the ticks that were not saved yet.
  const ncSaved = useRef({})

  useEffect(() => {
    if (skipDirty.current) {
      skipDirty.current = false
      return
    }
    setDirty(true)
  }, [exitRows, entryRows, ncValues])

  // The sheet and the bus log load as separate requests: the table never waits
  // for the transport list, and a save reloads only the sheet it changed.
  // A save only reloads the sheet it wrote, so unsaved rows on the other
  // tabs are never thrown away; the first load of a day still replaces all.
  // `ncSaved` keeps the last server state so a refresh can carry the
  // coordinator's unsaved ticks on the CC NC sheet over it.
  const applySheet = (sheet, only = 'all') => {
    skipDirty.current = true
    // What the server just sent is the saved state, so the sheet is clean.
    setDirty(false)
    if (only === 'all' || only === 'exit') {
      setExitRows(
        savedRowsLast(
          (sheet.exit || []).map((row) => ({
            key: row.rollNo,
            rollNo: row.rollNo,
            name: row.name,
            grade: row.grade,
            section: row.section,
            classLabel: row.classLabel,
            reason: row.restrictionReason || '',
            status: row.status || 'pending',
            saved: true,
          })),
          freshRolls.current.exit
        )
      )
    }
    if (only === 'all' || only === 'entry') {
      setEntryRows(
        savedRowsLast(
          (sheet.entry || []).map((row) => ({
            key: row.rollNo,
            rollNo: row.rollNo,
            name: row.name,
            grade: row.grade,
            section: row.section,
            classLabel: row.classLabel,
            subjects: row.subjects || '',
            saved: true,
          })),
          freshRolls.current.entry
        )
      )
    }
    if (only === 'all' || only === 'nc') {
      const nextNc = Object.fromEntries(
        (sheet.nc || []).map((row) => [
          `${row.grade}:${row.section}`,
          {
            count: String(row.count ?? ''),
            students: Array.isArray(row.students) ? row.students.join(', ') : String(row.students || ''),
            updatedInNe: Boolean(row.updatedInNe),
          },
        ])
      )
      setNcValues((current) => {
        if (only === 'all') {
          ncSaved.current = Object.fromEntries(
            Object.entries(nextNc).map(([key, value]) => [key, new Set(parseRollNos(value.students))])
          )
          return nextNc
        }
        // Keep the ticks the coordinator added but has not saved yet.
        const saved = ncSaved.current
        const merged = { ...nextNc }
        for (const [key, value] of Object.entries(current)) {
          const fresh = nextNc[key]
          if (!fresh) continue
          const known = saved[key] || new Set()
          const extra = parseRollNos(value.students).filter((roll) => !known.has(roll))
          if (!extra.length) continue
          merged[key] = {
            ...fresh,
            students: [...new Set([...parseRollNos(fresh.students), ...extra])].join(', '),
          }
        }
        ncSaved.current = Object.fromEntries(
          Object.entries(nextNc).map(([key, value]) => [key, new Set(parseRollNos(value.students))])
        )
        return merged
      })
    }
    if (only === 'all') setRemoved({ exit: [], entry: [] })
    else setRemoved((current) => ({ ...current, [only]: [] }))
    if (only === 'all') setLoadedKey(date)
  }

  const applyTransport = (transport) => {
    setBuses(transport.routes || [])
    setBusTimes(
      Object.fromEntries((transport.routes || []).map((route) => [route.route, route.arrivalTime || '']))
    )
  }

  // Only the sheet is reloaded after a save; the bus log is left as it is.
  const loadSheet = async (only = 'all') => applySheet(await api.dataEntry(date), only)

  const loadTransport = async () => {
    setBusLoading(true)
    try {
      // The bus tab shows arrival times and late counts, so it asks for the
      // light route list instead of every rider on every route.
      applyTransport(await api.transportToday({ date, lite: 1 }))
    } finally {
      setBusLoading(false)
    }
  }

  const load = async (fresh = false) => {
    // Yesterday's uncleared exit restrictions join today's sheet first, so the
    // rows are already there when the "appeared yesterday" pop-up opens.
    const [carried, sheet] = await Promise.all([
      fresh ? api.dataEntryCarryOver({ date }).catch(() => null) : null,
      api.dataEntry(date),
    ])

    applySheet(sheet)
    if (fresh) {
      setActiveNcSection(null)
      setNotice('')
      setError('')
      // Every fresh load of the day opens the pop-up, not only the load that
      // carried the rows over; a save refresh must not.
      setCarry(carried?.items?.length ? carried : null)
      setCarryOpen(Boolean(carried?.items?.length))
      setCarryNotes({})
      setCarryPicks({})
    }
    await loadTransport()
  }

  useEffect(() => {
    let alive = true
    Promise.resolve()
      .then(() => load(true))
      .catch((err) => {
        if (alive) setError(err.message)
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date])

  // Reloads just the sheet a save changed, and keeps its failure message.
  const refresh = async (what = 'sheet', only = 'all') => {
    try {
      await (what === 'transport' ? loadTransport() : loadSheet(only))
    } catch (err) {
      setError(err.message)
    }
  }

  const loading = loadedKey !== date

  // The pop-up's bookkeeping: who is still missing from today's sheet, who is
  // ticked, and whose extra reason has something typed in it.
  // Every student in the pop-up has a tick: a student already on today's sheet
  // starts ticked (untick to take them off), one who is missing starts
  // unticked (tick to put them on).
  const isPicked = (item) => {
    const pick = carryPicks[item.rollNo]
    return pick === undefined ? item.onTodaySheet : pick
  }
  const toAdd = carry ? carry.items.filter((item) => !item.onTodaySheet && isPicked(item)) : []
  const toRemove = carry ? carry.items.filter((item) => item.onTodaySheet && !isPicked(item)) : []
  const pickedCount = toAdd.length
  const notedCount = carry
    ? carry.items.filter((item) => String(carryNotes[item.rollNo] || '').trim()).length
    : 0

  // ---- shared row helpers ------------------------------------------------

  const lookup = async (index, rawRoll, sheet) => {
    const norm = rawRoll.trim().toUpperCase()
    if (norm.length < 4) return

    const setList = sheet === 'exit' ? setExitRows : setEntryRows
    const list = sheet === 'exit' ? exitRows : entryRows
    const repeat = list.find((row, i) => i !== index && row.rollNo.trim().toUpperCase() === norm)
    if (repeat) {
      // The same student can go on the sheet twice on purpose, with another
      // reason; the coordinator confirms it here first.
      setDuplicate({
        sheet,
        index,
        rollNo: norm,
        name: repeat.name || '',
        classLabel: repeat.classLabel || '',
        reason: (sheet === 'exit' ? repeat.reason : repeat.subjects) || '',
      })
      return
    }

    try {
      const res = await api.student(norm)
      const student = res?.student
      if (!student) return
      setList((current) =>
        current.map((row, i) =>
          i === index && row.rollNo.trim().toUpperCase() === norm
            ? { ...row, name: student.name, classLabel: classLabelOf(student.grade, student.section) }
            : row
        )
      )
    } catch {
      setList((current) =>
        current.map((row, i) => (i === index ? { ...row, name: 'Not on roster', classLabel: '' } : row))
      )
    }
  }

  const patch = (setList, index, values) =>
    setList((current) => current.map((row, i) => (i === index ? { ...row, ...values } : row)))

  // The RN dropdown lists the class picked on the row, so a new row never has
  // a roll number typed by hand.
  const loadRoster = async (grade, section) => {
    const key = `${grade}:${section}`
    setRosterBusy((current) => ({ ...current, [key]: true }))
    try {
      const res = await api.rosterStudents({ grade, section, limit: 200 })
      setRosters((current) => ({ ...current, [key]: res.rows || [] }))
    } catch (err) {
      setError(err.message)
    } finally {
      setRosterBusy((current) => {
        const next = { ...current }
        delete next[key]
        return next
      })
    }
  }

  const pickClass = (setList, index, key) => {
    const [grade, section] = key ? key.split(':') : ['', '']
    setList((current) =>
      current.map((row, i) =>
        i === index
          ? {
              ...row,
              grade,
              section,
              classLabel: grade ? classLabelOf(grade, section) : '',
              rollNo: '',
              name: '',
            }
          : row
      )
    )
    if (grade) loadRoster(grade, section)
  }

  const pickRoll = (setList, index, rollNo) => {
    setList((current) =>
      current.map((row, i) => {
        if (i !== index) return row
        const found = (rosters[classKeyOf(row)] || []).find((student) => student.rollNo === rollNo)
        return { ...row, rollNo, name: found?.name || '' }
      })
    )
  }

  const dropRow = (list, setList, sheet, index) => {
    const row = list[index]
    if (row?.saved && row.rollNo) {
      setRemoved((current) => ({ ...current, [sheet]: [...current[sheet], row.rollNo] }))
    }
    setList((current) => current.filter((_, i) => i !== index))
  }

  // ---- saves -------------------------------------------------------------

  const saveRestrictions = async (sheet, override = null) => {
    const isExit = sheet === 'exit'
    const list = override || (isExit ? exitRows : entryRows)
    const merged = new Map()

    // A student added twice with another reason is saved as one row with the
    // reasons joined, so a repeated roll number never overwrites the first.
    // Rows already on the register lead, so their status and reason survive and
    // the reason typed on a fresh row is the one appended.
    const ordered = [...list].sort((a, b) => Number(Boolean(b.saved)) - Number(Boolean(a.saved)))
    for (const row of ordered) {
      const rollNo = row.rollNo.trim().toUpperCase()
      if (!rollNo) continue
      const existing = merged.get(rollNo)

      if (isExit) {
        const reason = row.reason.trim()
        if (!existing) {
          merged.set(rollNo, {
            rollNo,
            reason,
            status: row.status,
            parts: reason ? [reason.toLowerCase()] : [],
          })
          continue
        }
        if (reason && !existing.parts.includes(reason.toLowerCase())) {
          existing.parts.push(reason.toLowerCase())
          existing.reason = existing.reason ? `${existing.reason} · ${reason}` : reason
        }
        continue
      }

      const subjects = row.subjects
        .split(/[,;/+]+/)
        .map((item) => item.trim())
        .filter(Boolean)
      if (!existing) {
        merged.set(rollNo, {
          rollNo,
          subjects,
          parts: subjects.map((item) => item.toLowerCase()),
        })
        continue
      }
      for (const subject of subjects) {
        if (existing.parts.includes(subject.toLowerCase())) continue
        existing.parts.push(subject.toLowerCase())
        existing.subjects.push(subject)
      }
    }

    const rows = [...merged.values()].map((row) =>
      isExit
        ? { rollNo: row.rollNo, reason: row.reason, status: row.status }
        : { rollNo: row.rollNo, subjects: row.subjects.join(', ') }
    )

    if (rows.length === 0 && removed[sheet].length === 0) {
      setError('Add at least one row to the sheet first.')
      return false
    }

    const waiting = list.find((row) => row.manual && classKeyOf(row) && !row.rollNo.trim())
    if (waiting) {
      setError(`Pick a roll number from ${waiting.classLabel} on the new row, or remove the row.`)
      return false
    }

    const addedRolls = list
      .filter((row) => !row.saved && row.rollNo.trim())
      .map((row) => row.rollNo.trim().toUpperCase())

    setBusy(sheet)
    setError('')
    setNotice('')
    try {
      const res = await api.saveDataEntry({ date, sheet, rows, removed: removed[sheet] })
      freshRolls.current = {
        ...freshRolls.current,
        [sheet]: [...new Set([...freshRolls.current[sheet], ...addedRolls])],
      }
      // Cleared rows are counted apart, so the notice never claims a row is
      // saved when it has just been taken off the register.
      const parts = []
      if (res.saved) parts.push(`${res.saved} row${res.saved === 1 ? '' : 's'} saved`)
      if (res.cleared) parts.push(`${res.cleared} row${res.cleared === 1 ? '' : 's'} removed`)
      setNotice(
        (parts.length ? parts.join(' · ') : 'No rows changed') +
          ` for ${prettyDate(date)}.` +
          (res.late ? ` Saved after the ${res.cutoff} am deadline.` : '')
      )
      if (res.repeats?.length) {
        setRepeats({
          sheet: sheet === 'exit' ? 'exit restriction' : 'entry restriction',
          date: previousDayOf(date),
          items: res.repeats,
        })
      } else {
        setRepeats(null)
      }
      if (res.errors?.length) {
        setError(
          `Skipped ${res.errors.length} row(s): ` +
            res.errors.map((item) => `${item.rollNo}: ${item.error}`).join('; ')
        )
      }
      await refresh('sheet', sheet)
      return true
    } catch (err) {
      setError(err.message)
      return false
    } finally {
      setBusy('')
    }
  }

  // "Do not add": a fresh row is dropped, an edited saved row keeps its place
  // with the roll number cleared so nothing on the register is lost.
  const cancelDuplicate = () => {
    const target = duplicate
    setDuplicate(null)
    if (!target) return

    const setList = target.sheet === 'exit' ? setExitRows : setEntryRows
    setList((current) => {
      const row = current[target.index]
      if (!row) return current
      const typed = String(target.sheet === 'exit' ? row.reason : row.subjects).trim()
      if (!row.saved && !typed) return current.filter((_, i) => i !== target.index)
      return current.map((item, i) =>
        i === target.index ? { ...item, rollNo: '', name: '', classLabel: '' } : item
      )
    })
  }

  const saveNc = async (values = ncValues) => {
    const rows = [
      ...PU1_SECTIONS.map((section) => ({ grade: 'PU1', section })),
      ...PU2_SECTIONS.map((section) => ({ grade: 'PU2', section })),
    ].map((row) => {
      const value = values[`${row.grade}:${row.section}`] || {}
      return {
        ...row,
        count: Number(value.count) || 0,
        students: String(value.students || '').trim(),
        updatedInNe: Boolean(value.updatedInNe),
      }
    })

    setBusy('nc')
    setError('')
    setNotice('')
    try {
      const res = await api.saveNcSheet({ date, rows })
      setNotice(`${res.saved} section row${res.saved === 1 ? '' : 's'} saved for ${prettyDate(date)}.`)
      await refresh('sheet', 'nc')
      return true
    } catch (err) {
      setError(err.message)
      return false
    } finally {
      setBusy('')
    }
  }

  // The pop-up lists everyone who missed yesterday's extra class. Students not
  // yet on today's sheet are ticked to add them, and a student already on it
  // can take another reason.
  const saveCarry = async () => {
    if (!carry) return
    const items = carry.items
      .map((item) => ({
        rollNo: item.rollNo,
        extraReason: String(carryNotes[item.rollNo] || '').trim(),
        add: !item.onTodaySheet && isPicked(item),
        remove: item.onTodaySheet && !isPicked(item),
      }))
      .filter((item) => item.add || item.remove || item.extraReason)
    if (items.length === 0) return

    const added = items.filter((item) => item.add).length
    const dropped = items.filter((item) => item.remove).length
    const noted = items.filter((item) => item.extraReason).length

    setCarryBusy(true)
    setError('')
    try {
      await api.dataEntryCarryOver({ date, items })
      setCarryOpen(false)
      setCarryNotes({})
      setCarryPicks({})
      await refresh('sheet', 'exit')
      // The pop-up lists who is left on the day, so its payload is fetched
      // again: keeping the old one would make a removed row impossible to
      // tick back on until the page was reloaded.
      try {
        const fresh = await api.dataEntryCarryOver({ date })
        setCarry(fresh?.items?.length ? fresh : null)
      } catch {
        // The save already went through; a failed refetch must not hide the
        // list behind the toolbar button.
      }
      const parts = []
      if (added) parts.push(`${added} row${added === 1 ? '' : 's'} added to today's sheet`)
      if (dropped) parts.push(`${dropped} row${dropped === 1 ? '' : 's'} taken off today's sheet`)
      if (noted) parts.push(`${noted} reason${noted === 1 ? '' : 's'} saved`)
      setNotice(`${parts.join(' · ')}.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setCarryBusy(false)
    }
  }

  const loadNcRoster = async (grade, section) => {
    setNcRosterLoading(true)
    try {
      const res = await api.ncSectionStudents(date, grade, section)
      setNcRoster(res.students || [])
    } finally {
      setNcRosterLoading(false)
    }
  }

  const openNcSection = async (grade, section) => {
    setActiveNcSection({ grade, section })
    setNcRoster([])
    setNcStudentQuery('')
    setNcReduceQty({})
    setError('')
    try {
      await loadNcRoster(grade, section)
    } catch (err) {
      setError(err.message)
    }
  }

  // An NC given on this sheet can be forgiven from the same list, so the
  // coordinator fixes a wrong count without waiting for a final approval.
  const reduceNcFor = async (student) => {
    const { grade, section } = activeNcSection
    const max = Number(student.ncCount) || 1
    const count = Math.round(Number(ncReduceQty[student.rollNo] || 1))
    if (!Number.isFinite(count) || count < 1 || count > max) {
      setError(
        `Enter between 1 and ${max} NC${max === 1 ? '' : 's'} for ${student.name}.`
      )
      return
    }

    setNcReducing(student.rollNo)
    setError('')
    setNotice('')
    try {
      const res = await api.reduceNc({
        date,
        grade,
        section,
        rollNo: student.rollNo,
        count,
      })
      setNotice(
        `${count} NC${count === 1 ? '' : 's'} reduced for ${student.name}. ` +
          `${res.remaining} left on ${prettyDate(date)}.`
      )
      setNcReduceQty((current) => {
        const next = { ...current }
        delete next[student.rollNo]
        return next
      })
      await refresh('sheet', 'nc')
      await loadNcRoster(grade, section)
    } catch (err) {
      setError(err.message)
    } finally {
      setNcReducing('')
    }
  }

  const setNcStudentSelected = (rollNo, checked) => {
    const key = `${activeNcSection.grade}:${activeNcSection.section}`
    setNcValues((current) => {
      const value = current[key] || {}
      const selected = new Set(parseRollNos(value.students))
      if (checked) selected.add(rollNo)
      else selected.delete(rollNo)
      return {
        ...current,
        [key]: { ...value, students: [...selected].join(', ') },
      }
    })
  }

  const setAllNcStudents = (selected) => {
    const key = `${activeNcSection.grade}:${activeNcSection.section}`
    setNcValues((current) => ({
      ...current,
      [key]: {
        ...(current[key] || {}),
        students: selected.map((student) => student.rollNo).join(', '),
      },
    }))
  }

  const saveNcSection = async () => {
    const { grade, section } = activeNcSection
    const value = ncValues[`${grade}:${section}`] || {}
    const selected = parseRollNos(value.students)
    setBusy('nc')
    setError('')
    setNotice('')
    try {
      await api.saveNcSheet({
        date,
        rows: [
          {
            grade,
            section,
            count: Number(value.count) || 0,
            students: selected,
            updatedInNe: Boolean(value.updatedInNe),
          },
        ],
      })
      setNotice(
        `${selected.length} student${selected.length === 1 ? '' : 's'} saved with NCs for ${classLabelOf(grade, section)}.`
      )
      // What was just saved is the new server state, so the next reload does
      // not mistake the saved ticks for unsaved ones.
      ncSaved.current = {
        ...ncSaved.current,
        [`${grade}:${section}`]: new Set(selected),
      }
      await refresh('sheet', 'nc')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  // A workbook fills the sheets as unsaved rows, so the coordinator reviews
  // them and presses each sheet's Save button exactly as for typed rows.
  const applyBulkUpload = async (parsed, saveNow = false) => {
    setUploadOpen(false)
    setError('')
    setNotice('')
    const parts = []
    // Row keys for the workbook's rows, so two uploads never share a key.
    bulkSeq.current += 1
    const stamp = bulkSeq.current
    const nextExit = [
      ...parsed.exit.map((row, index) => ({
        key: `bulk-${stamp}-exit-${index}`,
        rollNo: row.rollNo,
        name: row.name || '',
        classLabel: row.classLabel || '',
        reason: row.reason || '',
        status: row.status || 'pending',
        saved: false,
      })),
      ...exitRows,
    ]
    const nextEntry = parsed.entry.length
      ? [
          ...parsed.entry.map((row, index) => ({
            key: `bulk-${stamp}-entry-${index}`,
            rollNo: row.rollNo,
            name: row.name || '',
            classLabel: row.classLabel || '',
            subjects: row.subjects || '',
            saved: false,
          })),
          ...entryRows,
        ]
      : entryRows
    const nextNc = { ...ncValues }
    for (const row of parsed.nc) {
      nextNc[`${row.grade}:${row.section}`] = {
        count: row.count ? String(row.count) : '',
        students: row.students.join(', '),
        updatedInNe: Boolean(row.updatedInNe),
      }
    }

    if (parsed.exit.length) {
      setExitRows(nextExit)
      parts.push(`${parsed.exit.length} exit row${parsed.exit.length === 1 ? '' : 's'}`)
    }

    if (parsed.entry.length) {
      setEntryRows(nextEntry)
      parts.push(`${parsed.entry.length} entry row${parsed.entry.length === 1 ? '' : 's'}`)
    }

    if (parsed.nc.length) {
      setNcValues(nextNc)
      parts.push(`${parsed.nc.length} NC section${parsed.nc.length === 1 ? '' : 's'}`)
    }

    // Bus arrivals save straight away: the bus log records times, not rows.
    let busSaved = 0
    for (const row of parsed.bus) {
      const time = normalizeTime(row.arrivalTime)
      if (!time) continue
      try {
        await api.transportArrive(row.route, { date, time })
        busSaved += 1
      } catch {
        // A route that is not on today's bus log is skipped.
      }
    }
    if (busSaved) {
      await refresh('transport')
      parts.push(`${busSaved} bus arrival${busSaved === 1 ? '' : 's'}`)
    }

    if (parsed.exit.length) setTab('exit')
    else if (parsed.entry.length) setTab('entry')
    else if (parsed.nc.length) setTab('nc')

    if (parsed.exit.length) setTab('exit')
    else if (parsed.entry.length) setTab('entry')
    else if (parsed.nc.length) setTab('nc')

    if (saveNow && parts.length) {
      // Each sheet is saved from the lists built above, because the sheet state
      // has not been re-rendered yet.
      if (parsed.exit.length) await saveRestrictions('exit', nextExit)
      if (parsed.entry.length) await saveRestrictions('entry', nextEntry)
      if (parsed.nc.length) await saveNc(nextNc)
      setNotice(`Uploaded and saved ${parts.join(' · ')} for ${prettyDate(date)}.`)
      setUploadOpen(false)
      return
    }

    setNotice(
      parts.length
        ? `Loaded ${parts.join(' · ')}. Review the sheet and press Save.`
        : 'Nothing was loaded from that file.'
    )
  }

  const logArrival = async (route, raw = busTimes[route]) => {
    const time = normalizeTime(raw)
    if (!time) {
      setError(`Enter a valid arrival time for ${route}, e.g. 08:18.`)
      return
    }
    setBusTimes((current) => ({ ...current, [route]: time }))
    setBusy(route)
    setError('')
    setNotice('')
    try {
      const res = await api.transportArrive(route, { date, time })
      setNotice(`${route} arrival saved at ${time}, ${res.late ? 'late' : 'not late'} (cut-off ${res.cutoff}).`)
      await refresh('transport')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const setNc = (grade, section, values) =>
    setNcValues((current) => ({
      ...current,
      [`${grade}:${section}`]: { ...(current[`${grade}:${section}`] || {}), ...values },
    }))

  const activeNcValue = activeNcSection
    ? ncValues[`${activeNcSection.grade}:${activeNcSection.section}`] || {}
    : {}
  const activeNcRolls = parseRollNos(activeNcValue.students)
  const activeNcRollSet = new Set(activeNcRolls)
  const visibleNcRoster = ncRoster.filter((student) => {
    const query = ncStudentQuery.trim().toLowerCase()
    return !query || student.rollNo.toLowerCase().includes(query) || student.name.toLowerCase().includes(query)
  })

  // The day's sheet has to be finished before the deadline; the clock comes
  // from the school's time zone, not the browser's.
  const isToday = date === istToday()
  const minutesLeft = toMinutes(ENTRY_DEADLINE) - toMinutes(istClockNow())
  const deadlinePassed = isToday && minutesLeft < 0
  const deadline = !isToday
    ? 'Every section’s data must be entered before 10:30 am on the day itself.'
    : deadlinePassed
      ? 'The 10:30 am deadline has passed. Entries saved now are marked late.'
      : `Every section’s data must be entered before 10:30 am today · ${minutesLeft} minute${minutesLeft === 1 ? '' : 's'} left.`

  // The filter narrows the sheet rows, the NC section list and the class picker
  // to one year; "All" leaves everything visible.
  const classGroups =
    year === 'ALL' ? CLASS_GROUPS : CLASS_GROUPS.filter((group) => group.grade === year)
  // A row whose class has not been picked yet is always shown, so “Add row”
  // under a filter never opens an invisible row.
  const matchesYear = (row) => year === 'ALL' || !classKeyOf(row) || yearOfRow(row) === year
  const visibleExit = exitRows
    .map((row, index) => ({ row, index }))
    .filter(
      ({ row }) =>
        matchesYear(row) &&
        (!selectedExitSections.length ||
          !classKeyOf(row) ||
          selectedExitSections.includes(classKeyOf(row)))
    )
  const visibleEntry = entryRows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => matchesYear(row))

  return (
    <div className="de-wrap">
      {notice ? <div className="de-notice">{notice}</div> : null}
      {error ? <div className="banner">{error}</div> : null}
      <p className={`de-deadline${deadlinePassed ? ' is-late' : ''}`} role="status">
        {deadline}
      </p>

      <div className="de-sheet">
        {!activeNcSection ? (
          <div className="de-head">
            <div className="de-tabs" role="tablist" aria-label="Workbook sheets">
              {TABS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  className={`de-tab${tab === item.id ? ' is-active' : ''}`}
                  onClick={() => {
                    setTab(item.id)
                    setNotice('')
                    setError('')
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {tab !== 'bus' ? (
              <div className="de-year" role="group" aria-label="Year filter">
                {[
                  { id: 'ALL', label: 'All' },
                  { id: 'PU1', label: '1PU' },
                  { id: 'PU2', label: '2PU' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={year === item.id}
                    className={`de-year-btn${year === item.id ? ' is-active' : ''}`}
                    onClick={() => setYear(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {loading ? <p className="de-loading">Loading the sheets…</p> : null}

      {!loading && tab === 'exit' ? (
        <ExcelSheet
          reserveHeader
          meta={
            year === 'ALL' && selectedExitSections.length === 0
              ? `${exitRows.length} row${exitRows.length === 1 ? '' : 's'}`
              : `${visibleExit.length} of ${exitRows.length} rows`
          }
          barStart={
            <div className="de-actions">
              <SectionMultiFilter
                sections={SECTION_FILTER_OPTIONS}
                selected={selectedExitSections}
                onChange={(next) => {
                  setSelectedExitSections(next)
                  setYear('ALL')
                }}
              />
              <button
                type="button"
                className="de-btn is-icon"
                onClick={() => setScanOpen(true)}
              >
                <ScanIcon />
                Scan &amp; upload
              </button>
              <button type="button" className="de-btn" onClick={() => setUploadOpen(true)}>
                Bulk upload
              </button>
            </div>
          }
          columns={[
            'Sl. No.',
            'SEC',
            'RN',
            'NAME',
            'REASON',
            'STATUS',
          ]}
          toolbar={
            <div className="de-actions">
              {carry ? (
                <button
                  type="button"
                  className="de-btn"
                  onClick={() => setCarryOpen(true)}
                  title={`Students still on an exit restriction on ${prettyDate(carry.previousDate)}`}
                >
                  Yesterday’s missed ER · {carry.items.length}
                </button>
              ) : null}
              <button type="button" className="de-btn" onClick={() => setExitRows([emptyExit(), ...exitRows])}>
                + Add row
              </button>
            </div>
          }
        >
          {exitRows.length === 0 ? (
            <tr>
              <td className="xls-empty" colSpan={6}>
                No exit restrictions on this date. Use “Add row” to type one.
              </td>
            </tr>
          ) : visibleExit.length === 0 ? (
            <tr>
              <td className="xls-empty" colSpan={6}>
                {selectedExitSections.length
                  ? 'No rows match the selected class sections.'
                  : `No ${year === 'PU1' ? '1PU' : '2PU'} rows on this sheet. Choose “All” to see every class.`}
              </td>
            </tr>
          ) : (
            visibleExit.map(({ row, index }, position) => (
              <tr key={row.key} className="xls-row">
                <td className="xls-no">{position + 1}</td>
                <td className="de-sec">
                  {row.manual ? (
                    <SheetSelect
                      className="is-sec"
                      value={classKeyOf(row)}
                      placeholder="Pick class"
                      groups={classGroups.map((group) => ({
                        label: classLabelOf(group.grade, 'A').slice(0, 2),
                        items: group.sections.map((section) => ({
                          value: `${group.grade}:${section}`,
                          label: classLabelOf(group.grade, section),
                        })),
                      }))}
                      onChange={(next) => pickClass(setExitRows, index, next)}
                    />
                  ) : (
                    row.classLabel || '-'
                  )}
                </td>
                <td>
                  {row.manual ? (
                    <SheetSelect
                      className="is-roll"
                      wide
                      value={row.rollNo}
                      disabled={!classKeyOf(row)}
                      placeholder={
                        !classKeyOf(row)
                          ? 'Pick class first'
                          : rosterBusy[classKeyOf(row)]
                            ? 'Loading…'
                            : 'Pick RN'
                      }
                      groups={[
                        {
                          items: (rosters[classKeyOf(row)] || []).map((student) => ({
                            value: student.rollNo,
                            label: `${student.rollNo} · ${student.name}`,
                          })),
                        },
                      ]}
                      onOpen={() => {
                        if (classKeyOf(row) && !rosters[classKeyOf(row)] && !rosterBusy[classKeyOf(row)]) {
                          loadRoster(row.grade, row.section)
                        }
                      }}
                      onChange={(next) => pickRoll(setExitRows, index, next)}
                    />
                  ) : (
                    <input
                      className="de-input is-roll"
                      value={row.rollNo}
                      placeholder="26A141"
                      onChange={(event) => patch(setExitRows, index, { rollNo: event.target.value })}
                      onBlur={(event) => lookup(index, event.target.value, 'exit')}
                    />
                  )}
                </td>
                <td className="xls-name">{row.name || '-'}</td>
                <td>
                  <input
                    className="de-input"
                    value={row.reason}
                    placeholder="Crossed 3 NC's 16/11"
                    onChange={(event) => patch(setExitRows, index, { reason: event.target.value })}
                  />
                </td>
                <td className="xls-actions">
                  <select
                    className={`de-input is-status${row.status ? ` st-${row.status}` : ''}`}
                    value={['acknowledged', 'absent', 'excused'].includes(row.status) ? row.status : ''}
                    aria-label={`Status for ${row.name || row.rollNo || 'student'}`}
                    onChange={(event) => patch(setExitRows, index, { status: event.target.value })}
                  >
                    <option value="">Choose status</option>
                    <option value="acknowledged">Acknowledged</option>
                    <option value="absent">Absent</option>
                    <option value="excused">Excused</option>
                  </select>
                  <button
                    type="button"
                    className="de-del"
                    title="Remove row"
                    onClick={() => dropRow(exitRows, setExitRows, 'exit', index)}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))
          )}
        </ExcelSheet>
      ) : null}

      {!loading && tab === 'entry' ? (
        <ExcelSheet
          reserveHeader
          meta={
            year === 'ALL'
              ? `${entryRows.length} row${entryRows.length === 1 ? '' : 's'}`
              : `${visibleEntry.length} of ${entryRows.length} rows`
          }
          barStart={
            <div className="de-actions">
              <button
                type="button"
                className="de-btn is-icon"
                onClick={() => setScanOpen(true)}
              >
                <ScanIcon />
                Scan &amp; upload
              </button>
              <button type="button" className="de-btn" onClick={() => setUploadOpen(true)}>
                Bulk upload
              </button>
            </div>
          }
          columns={['Sl. No.', 'Class', 'RN', 'Name', 'NOC Pending', { key: 'del', label: '' }]}
          toolbar={
            <div className="de-actions">
              <button type="button" className="de-btn" onClick={() => setEntryRows([emptyEntry(), ...entryRows])}>
                + Add row
              </button>
            </div>
          }
        >
          {entryRows.length === 0 ? (
            <tr>
              <td className="xls-empty" colSpan={6}>
                No pending entry NOCs on this date. Use “Add row” to type one.
              </td>
            </tr>
          ) : visibleEntry.length === 0 ? (
            <tr>
              <td className="xls-empty" colSpan={6}>
                No {year === 'PU1' ? '1PU' : '2PU'} rows on this sheet. Choose “All” to see every
                class.
              </td>
            </tr>
          ) : (
            visibleEntry.map(({ row, index }, position) => (
              <tr key={row.key} className="xls-row">
                <td className="xls-no">{position + 1}</td>
                <td className="de-sec">
                  {row.manual ? (
                    <SheetSelect
                      className="is-sec"
                      value={classKeyOf(row)}
                      placeholder="Pick class"
                      groups={classGroups.map((group) => ({
                        label: classLabelOf(group.grade, 'A').slice(0, 2),
                        items: group.sections.map((section) => ({
                          value: `${group.grade}:${section}`,
                          label: classLabelOf(group.grade, section),
                        })),
                      }))}
                      onChange={(next) => pickClass(setEntryRows, index, next)}
                    />
                  ) : (
                    row.classLabel || '-'
                  )}
                </td>
                <td>
                  {row.manual ? (
                    <SheetSelect
                      className="is-roll"
                      wide
                      value={row.rollNo}
                      disabled={!classKeyOf(row)}
                      placeholder={
                        !classKeyOf(row)
                          ? 'Pick class first'
                          : rosterBusy[classKeyOf(row)]
                            ? 'Loading…'
                            : 'Pick RN'
                      }
                      groups={[
                        {
                          items: (rosters[classKeyOf(row)] || []).map((student) => ({
                            value: student.rollNo,
                            label: `${student.rollNo} · ${student.name}`,
                          })),
                        },
                      ]}
                      onOpen={() => {
                        if (classKeyOf(row) && !rosters[classKeyOf(row)] && !rosterBusy[classKeyOf(row)]) {
                          loadRoster(row.grade, row.section)
                        }
                      }}
                      onChange={(next) => pickRoll(setEntryRows, index, next)}
                    />
                  ) : (
                    <input
                      className="de-input is-roll"
                      value={row.rollNo}
                      placeholder="26A131"
                      onChange={(event) => patch(setEntryRows, index, { rollNo: event.target.value })}
                      onBlur={(event) => lookup(index, event.target.value, 'entry')}
                    />
                  )}
                </td>
                <td className="xls-name">{row.name || '-'}</td>
                <td>
                  <input
                    className="de-input"
                    value={row.subjects}
                    placeholder="BS, ECO, STATS"
                    onChange={(event) => patch(setEntryRows, index, { subjects: event.target.value })}
                  />
                </td>
                <td className="xls-actions">
                  <button
                    type="button"
                    className="de-del"
                    title="Remove row"
                    onClick={() => dropRow(entryRows, setEntryRows, 'entry', index)}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))
          )}
        </ExcelSheet>
      ) : null}

      {!loading && tab === 'nc' && !activeNcSection ? (
        <div className="de-nc">
          {classGroups.map((group) => (
            <ExcelSheet
              key={group.grade}
              reserveHeader
              columns={['Section', 'NC Count', 'Updated in NE', 'Students']}
            >
              {group.sections.map((section) => {
                const value = ncValues[`${group.grade}:${section}`] || {}
                const studentCount = parseRollNos(value.students).length
                return (
                  <tr key={section} className="xls-row">
                    <td className="de-sec">{classLabelOf(group.grade, section)}</td>
                    <td>
                      <input
                        className="de-input is-count"
                        type="number"
                        min="0"
                        placeholder="0"
                        value={value.count ?? ''}
                        onChange={(event) => setNc(group.grade, section, { count: event.target.value })}
                      />
                    </td>
                    <td>
                      <select
                        className="de-input is-status"
                        value={value.updatedInNe ? 'yes' : 'no'}
                        onChange={(event) => setNc(group.grade, section, { updatedInNe: event.target.value === 'yes' })}
                      >
                        <option value="no">Not set</option>
                        <option value="yes">Yes - CC</option>
                      </select>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="de-btn"
                        onClick={() => openNcSection(group.grade, section)}
                      >
                        Manage students ({studentCount})
                      </button>
                    </td>
                  </tr>
                )
              })}
            </ExcelSheet>
          ))}

        </div>
      ) : null}

      {!loading && activeNcSection ? (
        <div className="de-nc-page">
          <div className="de-nc-page-head">
            <button type="button" className="de-btn" onClick={() => setActiveNcSection(null)}>
              ← All sections
            </button>
            <div>
              <h2>{classLabelOf(activeNcSection.grade, activeNcSection.section)} students</h2>
              <p>Select the students who should receive an NC for {prettyDate(date)}.</p>
            </div>
          </div>

          <ExcelSheet
            title="Section roster"
            meta={`${ncRoster.length} students · ${activeNcRolls.length} selected`}
            toolbar={
              <div className="de-nc-roster-tools">
                <input
                  className="de-input de-nc-student-search"
                  type="search"
                  aria-label="Search students"
                  placeholder="Search name or roll number"
                  value={ncStudentQuery}
                  onChange={(event) => setNcStudentQuery(event.target.value)}
                />
                <button
                  type="button"
                  className="de-btn"
                  disabled={ncRosterLoading || busy === 'nc'}
                  onClick={() => setAllNcStudents(ncRoster)}
                >
                  Select all
                </button>
                <button
                  type="button"
                  className="de-btn"
                  disabled={ncRosterLoading || busy === 'nc'}
                  onClick={() => setAllNcStudents([])}
                >
                  Clear all
                </button>
              </div>
            }
            columns={['Sl. No.', 'Roll No.', 'Name', 'NCs', 'Give NC', 'Reduce']}
          >
            {ncRosterLoading ? (
              <tr>
                <td className="xls-empty" colSpan={6}>Loading students…</td>
              </tr>
            ) : visibleNcRoster.length === 0 ? (
              <tr>
                <td className="xls-empty" colSpan={6}>
                  {ncRoster.length ? 'No students match this search.' : 'No students found for this section.'}
                </td>
              </tr>
            ) : (
              visibleNcRoster.map((student, index) => (
                <tr key={student.rollNo} className="xls-row">
                  <td className="xls-no">{index + 1}</td>
                  <td className="de-sec">{student.rollNo}</td>
                  <td className="xls-name">{student.name}</td>
                  <td>
                    <span className="xls-count">{student.ncCount || 0}</span>
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      checked={activeNcRollSet.has(student.rollNo)}
                      aria-label={`Give NC to ${student.name}`}
                      disabled={busy === 'nc'}
                      onChange={(event) => setNcStudentSelected(student.rollNo, event.target.checked)}
                    />
                  </td>
                  <td>
                    {student.ncCount ? (
                      <div className="de-nc-reduce">
                        <input
                          className="de-input is-count"
                          type="number"
                          min="1"
                          max={student.ncCount}
                          step="1"
                          aria-label={`Reduce NCs for ${student.name}`}
                          value={ncReduceQty[student.rollNo] ?? 1}
                          disabled={ncReducing === student.rollNo}
                          onChange={(event) =>
                            setNcReduceQty((current) => ({
                              ...current,
                              [student.rollNo]: event.target.value,
                            }))
                          }
                        />
                        <button
                          type="button"
                          className="de-btn"
                          disabled={busy === 'nc' || ncReducing === student.rollNo}
                          onClick={() => reduceNcFor(student)}
                        >
                          {ncReducing === student.rollNo ? 'Reducing…' : 'Reduce'}
                        </button>
                      </div>
                    ) : (
                      <span className="xls-count">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </ExcelSheet>
        </div>
      ) : null}

      {!loading && tab === 'bus' ? (
        <ExcelSheet
          reserveHeader
          meta={`${buses.filter((bus) => bus.late).length} late route${buses.filter((bus) => bus.late).length === 1 ? '' : 's'}`}
          columns={['Sl. No.', 'Route', 'Scheduled', 'Arrival', 'Late / Not late', 'Students late on this route']}
        >
          {busLoading && buses.length === 0 ? (
            <tr>
              <td className="xls-empty" colSpan={6}>
                Loading the bus routes…
              </td>
            </tr>
          ) : buses.length === 0 ? (
            <tr>
              <td className="xls-empty" colSpan={6}>
                No routes on the bus log for this date.
              </td>
            </tr>
          ) : (
            buses.map((bus, index) => (
              <tr key={bus.route} className={`xls-row ${bus.late ? 'is-late' : 'is-ok'}`}>
                <td className="xls-no">{index + 1}</td>
                <td className="xls-route">{bus.route}</td>
                <td className="xls-time">{bus.scheduledTime || '-'}</td>
                <td>
                  <input
                    className="de-input is-roll"
                    type="text"
                    inputMode="text"
                    placeholder="HH:MM"
                    maxLength={5}
                    aria-label={`Arrival time for ${bus.route}`}
                    value={busTimes[bus.route] ?? ''}
                    disabled={busy === bus.route}
                    onChange={(event) => setBusTimes({ ...busTimes, [bus.route]: event.target.value })}
                    onBlur={(event) => {
                      const typed = event.target.value
                      if (normalizeTime(typed) !== normalizeTime(bus.arrivalTime)) {
                        logArrival(bus.route, typed)
                      } else {
                        setBusTimes({ ...busTimes, [bus.route]: normalizeTime(typed) })
                      }
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur()
                    }}
                  />
                </td>
                <td>
                  {bus.arrivalTime ? (
                    <span className={`xls-badge ${bus.late ? 'is-late' : 'is-ok'}`}>
                      {bus.late ? 'Late' : 'Not late'}
                    </span>
                  ) : (
                    <span className="xls-badge is-pending">Not arrived</span>
                  )}
                </td>
                <td>
                  <span className="xls-count">
                    {bus.studentsLate ?? bus.students?.filter((student) => student.busLate).length ?? 0}{' '}
                    student
                    {(bus.studentsLate ?? bus.students?.filter((student) => student.busLate).length ?? 0) === 1
                      ? ''
                      : 's'}
                  </span>
                </td>
              </tr>
            ))
          )}
        </ExcelSheet>
      ) : null}
      </div>

      {!loading && !activeNcSection && tab !== 'bus' ? (
        <div className="de-savebar">
          <span className={`de-save-status${dirty ? ' is-dirty' : ''}`}>
            <span className="de-dot" aria-hidden="true" />
            {dirty ? 'Unsaved changes' : 'All changes saved'}
          </span>
          <button
            type="button"
            className="de-btn is-primary"
            disabled={busy === tab}
            onClick={() => (tab === 'nc' ? saveNc() : saveRestrictions(tab))}
          >
            {busy === tab ? 'Saving…' : tab === 'nc' ? 'Save NC sheet' : 'Save sheet'}
          </button>
        </div>
      ) : null}

      {!loading && activeNcSection ? (
        <div className="de-savebar">
          <span className={`de-save-status${dirty ? ' is-dirty' : ''}`}>
            <span className="de-dot" aria-hidden="true" />
            {dirty ? 'Unsaved changes' : 'All changes saved'}
          </span>
          <button
            type="button"
            className="de-btn is-primary"
            disabled={busy === 'nc' || ncRosterLoading}
            onClick={saveNcSection}
          >
            {busy === 'nc' ? 'Saving…' : 'Save student NCs'}
          </button>
        </div>
      ) : null}

      {uploadOpen ? (
        <ExcelBulkUpload onClose={() => setUploadOpen(false)} onLoad={applyBulkUpload} />
      ) : null}

      {scanOpen ? (
        <StudentIdScan
          date={date}
          onClose={() => setScanOpen(false)}
          onDone={(message) => {
            setNotice(message)
            refresh()
          }}
        />
      ) : null}

      {duplicate ? (
        <div className="de-modal" role="presentation" onClick={cancelDuplicate}>
          <div
            className="de-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Student already on the list"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="de-dialog-head">
              <h3>Already on this list</h3>
              <button
                type="button"
                className="de-dialog-close"
                aria-label="Close"
                onClick={cancelDuplicate}
              >
                ✕
              </button>
            </div>
            <p className="de-dialog-sub">
              {duplicate.rollNo}
              {duplicate.name ? ` · ${duplicate.name}` : ''}
              {duplicate.classLabel ? ` · ${duplicate.classLabel}` : ''} is already on the{' '}
              {duplicate.sheet === 'exit' ? 'exit' : 'entry'} restriction list
              {duplicate.reason ? ` (${duplicate.reason})` : ''}. Do you want to add it again with a
              different reason?
            </p>
            <div className="de-dialog-actions">
              <button type="button" className="de-btn is-primary" onClick={() => setDuplicate(null)}>
                Add again
              </button>
              <button type="button" className="de-btn" onClick={cancelDuplicate}>
                Do not add
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {carry && carryOpen ? (
        <div className="de-modal" role="presentation" onClick={() => setCarryOpen(false)}>
          <div
            className="de-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Yesterday's missed ER"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="de-dialog-head">
              <h3>Missed ER on {prettyDate(carry.previousDate)}</h3>
              <button
                type="button"
                className="de-dialog-close"
                aria-label="Close"
                onClick={() => setCarryOpen(false)}
              >
                ✕
              </button>
            </div>
            <p className="de-dialog-sub">
              {carry.items.length} {carry.items.length === 1 ? 'student was' : 'students were'} still
              on an exit restriction on {prettyDate(carry.previousDate)}. Tick the ones to keep on
              today's sheet and untick the ones to take off; a student already on it can take
              another reason instead.
            </p>
            <div className="de-dialog-actions">
              <button
                type="button"
                className="de-btn"
                disabled={carryBusy || carry.items.length === 0}
                onClick={() =>
                  setCarryPicks(Object.fromEntries(carry.items.map((item) => [item.rollNo, true])))
                }
              >
                Select all {carry.items.length ? `(${carry.items.length})` : ''}
              </button>
              <button
                type="button"
                className="de-btn"
                disabled={carryBusy || carry.items.length === 0}
                onClick={() =>
                  setCarryPicks(Object.fromEntries(carry.items.map((item) => [item.rollNo, false])))
                }
              >
                Clear
              </button>
            </div>
            <ul className="de-repeat-list">
              {[...carry.items]
                .sort((a, b) => Number(a.onTodaySheet) - Number(b.onTodaySheet))
                .map((item) => (
                <li key={item.rollNo}>
                  <label className="de-repeat-pick">
                    <input
                      type="checkbox"
                      checked={isPicked(item)}
                      onChange={(event) =>
                        setCarryPicks((current) => ({
                          ...current,
                          [item.rollNo]: event.target.checked,
                        }))
                      }
                    />
                    <strong>{item.name}</strong>
                  </label>
                  <span className="de-repeat-meta">
                    {item.rollNo} · {item.classLabel} ·{' '}
                    {item.status === 'acknowledged'
                      ? 'Acknowledged by the teacher'
                      : item.status === 'absent'
                        ? 'Absent'
                        : item.status === 'excused'
                          ? 'Excused'
                          : 'Pending'}
                    {item.extraClass
                      ? ` · Extra class: ${item.extraClass === 'attended' ? 'turned up' : 'did not turn up'}`
                      : ''}
                    {item.onTodaySheet ? ' · Already on today’s sheet' : ''}
                  </span>
                  <span className="de-repeat-meta">Yesterday's reason: {item.reason}</span>
                  {item.onTodaySheet ? (
                    <input
                      className="de-input"
                      value={carryNotes[item.rollNo] || ''}
                      placeholder="Add another reason"
                      aria-label={`Add another reason for ${item.name}`}
                      onChange={(event) =>
                        setCarryNotes((current) => ({ ...current, [item.rollNo]: event.target.value }))
                      }
                    />
                  ) : null}
                </li>
              ))}
            </ul>
            <div className="de-dialog-actions">
              <button
                type="button"
                className="de-btn is-primary"
                disabled={
                  carryBusy ||
                  (pickedCount === 0 && toRemove.length === 0 && notedCount === 0)
                }
                onClick={saveCarry}
              >
                {carryBusy
                  ? 'Saving…'
                  : [
                      pickedCount ? `Add ${pickedCount} to today` : '',
                      toRemove.length ? `take ${toRemove.length} off` : '',
                      notedCount ? 'save reasons' : '',
                    ]
                      .filter(Boolean)
                      .join(' + ') || 'Save changes'}
              </button>
              <button
                type="button"
                className="de-btn"
                disabled={carryBusy}
                onClick={() => setCarryOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {repeats ? (
        <div
          className="de-modal"
          role="presentation"
          onClick={() => setRepeats(null)}
        >
          <div
            className="de-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Student appeared yesterday too"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="de-dialog-head">
              <h3>Appeared yesterday too</h3>
              <button
                type="button"
                className="de-dialog-close"
                aria-label="Close"
                onClick={() => setRepeats(null)}
              >
                ✕
              </button>
            </div>
            <p className="de-dialog-sub">
              {repeats.items.length} {repeats.items.length === 1 ? 'student is' : 'students are'} on
              the {repeats.sheet} sheet for both {prettyDate(repeats.date)} and{' '}
              {prettyDate(date)}. Check whether yesterday's row should still stand.
            </p>
            <ul className="de-repeat-list">
              {repeats.items.map((item) => (
                <li key={`${item.rollNo}-${item.date}`}>
                  <strong>{item.name}</strong>
                  <span className="de-repeat-meta">
                    {item.rollNo} · {item.classLabel}
                    {item.reason ? ` · ${item.reason}` : ''}
                  </span>
                </li>
              ))}
            </ul>
            <div className="de-dialog-actions">
              <button type="button" className="de-btn is-primary" onClick={() => setRepeats(null)}>
                Got it
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
