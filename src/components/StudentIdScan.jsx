import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { classLabelOf, readCard, readRollNo, tidy } from '../lib/idcard.js'

const MAX_FRAME_EDGE = 1400

const classLabelOfStudent = (student) => classLabelOf(student.grade, student.section)

// A frame of the card, scaled to a readable size before it is read; the
// camera and a picked photo both go through it.
const frameOf = (source) => {
  const width = source.videoWidth || source.naturalWidth
  const height = source.videoHeight || source.naturalHeight
  const scale = Math.min(1, MAX_FRAME_EDGE / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

const loadImage = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('That photo could not be opened.'))
    }
    image.src = url
  })

// A barcode or QR on the card is read by the browser itself when it can.
const readBarcode = async (canvas) => {
  const Detector = window.BarcodeDetector
  if (!Detector) return ''
  try {
    const supported = await Detector.getSupportedFormats()
    const wanted = [
      'qr_code', 'code_128', 'code_39', 'code_93', 'codabar',
      'itf', 'pdf417', 'data_matrix', 'ean_13', 'upc_a', 'upc_e',
    ]
    const formats = wanted.filter((format) => supported.includes(format))
    if (formats.length === 0) return ''
    const codes = await new Detector({ formats }).detect(canvas)
    return codes
      .map((code) => code.rawValue)
      .filter(Boolean)
      .join('\n')
  } catch {
    return ''
  }
}

// When the Settings lists are missing the actions are disabled rather than
// sent with a guessed reason the backend would reject.
const SettingsMissing = ({ state, onRetry, what }) => (
  <div className="de-scan-row">
    <span className="de-repeat-meta">
      {state === 'loading'
        ? `Loading the ${what} from Settings…`
        : `The ${what} are not loaded, so nothing is sent.`}
    </span>
    <button type="button" className="de-btn" disabled={state === 'loading'} onClick={onRetry}>
      {state === 'loading' ? 'Loading…' : 'Retry Settings'}
    </button>
  </div>
)

// The scan-and-upload button beside Bulk upload. The camera reads the card,
// the roll number finds the student, and the profile opens with the actions
// the coordinator needs on the spot: give or reduce NCs, and put an exit or
// entry restriction on the student.
export default function StudentIdScan({ date, onClose, onDone }) {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const workerRef = useRef(null)
  const [cameraKey, setCameraKey] = useState(0)
  const [phase, setPhase] = useState('camera')
  const [ready, setReady] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [status, setStatus] = useState('Hold the ID card in the frame and tap Scan card.')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [fields, setFields] = useState({ rollNo: '', name: '', classLabel: '' })
  const [scanned, setScanned] = useState([])
  const [profile, setProfile] = useState(null)
  const [ncCount, setNcCount] = useState(0)
  const [settings, setSettings] = useState({ exitReasons: [], entrySubjects: [] })
  // 'idle' until the profile asks for it; the restriction actions stay
  // disabled unless it is ready, so a guessed reason is never sent.
  const [settingsState, setSettingsState] = useState('idle')
  const [candidates, setCandidates] = useState([])
  const [busy, setBusy] = useState('')
  const [giveCount, setGiveCount] = useState('1')
  const [giveReason, setGiveReason] = useState('')
  const [reduceCount, setReduceCount] = useState('1')
  const [exitReason, setExitReason] = useState('')
  const [exitUntilResolved, setExitUntilResolved] = useState(true)
  const [exitEndDate, setExitEndDate] = useState(date)
  const [entrySubjects, setEntrySubjects] = useState([])

  // The camera runs only while the card is being scanned, never behind the
  // profile, so the device's camera light goes off after the shot.
  useEffect(() => {
    if (phase !== 'camera') return undefined
    let cancelled = false
    const hint = setTimeout(() => {
      if (!cancelled) setBlocked(true)
    }, 6000)

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setBlocked(true)
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => {})
        }
        setBlocked(false)
        setReady(true)
      } catch {
        if (!cancelled) setBlocked(true)
      }
    }

    start()

    return () => {
      cancelled = true
      clearTimeout(hint)
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      setReady(false)
    }
  }, [phase, cameraKey])

  // The text reader is created on the first scan and kept for the next one.
  useEffect(
    () => () => {
      workerRef.current?.terminate().catch(() => {})
      workerRef.current = null
    },
    []
  )

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setReady(false)
  }

  const readText = async (canvas) => {
    setStatus('Reading the printed text… the first scan loads the text reader.')
    const { createWorker, PSM } = await import('tesseract.js')
    if (!workerRef.current) {
      const worker = await createWorker('eng')
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
      workerRef.current = worker
    }
    const { data } = await workerRef.current.recognize(canvas)
    return data?.text || ''
  }

  // A barcode is exact, so it is used as it is; the printed text is read
  // only when the frame carries no readable code.
  const readCanvas = async (canvas) => {
    const barcode = await readBarcode(canvas)
    if (barcode && readRollNo(barcode)) return barcode
    return (await readText(canvas)) || barcode
  }

  const applyRead = async (text) => {
    const lines = tidy(text)
    if (lines.length === 0) {
      throw new Error('Nothing was read from the card. Move closer and try again.')
    }
    setScanned(lines)
    setError('')
    const card = readCard(text)
    setFields(card)
    setPhase('review')
    if (card.rollNo) {
      setStatus('Roll number read from the card. Finding the student…')
      await find(card.rollNo, card.name)
    } else {
      setStatus('Check the roll number the card read, then find the student.')
    }
  }

  // The card does not always read: the roll number can be typed instead, on
  // the same review screen, so the profile still opens from a failed scan.
  const manualEntry = (
    message = 'Type the roll number from the card, then press Find student.',
    failure = ''
  ) => {
    stopCamera()
    setScanned([])
    setFields({ rollNo: '', name: '', classLabel: '' })
    setPhase('review')
    setStatus(message)
    setError(failure)
  }

  const scan = async () => {
    const video = videoRef.current
    if (!video?.videoWidth) {
      setError('The camera is not ready yet. Try again in a moment.')
      return
    }
    const canvas = frameOf(video)
    stopCamera()
    setPhase('reading')
    setError('')
    setStatus('Reading the card…')
    try {
      await applyRead(await readCanvas(canvas))
    } catch (err) {
      manualEntry('The card could not be read. Type the roll number instead.', err.message)
    }
  }

  const pickPhoto = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    stopCamera()
    setPhase('reading')
    setError('')
    setStatus('Reading the photo…')
    try {
      await applyRead(await readCanvas(frameOf(await loadImage(file))))
    } catch (err) {
      manualEntry('That photo could not be read. Type the roll number instead.', err.message)
    }
  }

  const searchByName = async (name) => {
    const query = String(name || '').trim()
    if (query.length < 3) return []
    try {
      const res = await api.search(query)
      return (res.students || []).slice(0, 6)
    } catch {
      return []
    }
  }

  // The school's exit reasons and pending subjects, only ever taken as read
  // from Settings: a failed load leaves the actions disabled.
  const loadSettings = async () => {
    setSettingsState('loading')
    try {
      const loaded = await api.settings()
      const reasons = loaded.exitReasons || []
      setSettings({ exitReasons: reasons, entrySubjects: loaded.entrySubjects || [] })
      setExitReason((current) => (reasons.includes(current) ? current : reasons[0] || ''))
      setSettingsState('ready')
    } catch (err) {
      setSettingsState('error')
      setError(`The Settings lists could not be loaded: ${err.message}`)
    }
  }

  const reloadProfile = async () => {
    if (!profile) return
    try {
      const refreshed = await api.student(profile.student.rollNo)
      setProfile((current) => ({
        ...current,
        ...refreshed,
        student: refreshed.student || current.student,
      }))
    } catch {
      // The action already went through; the profile keeps its old list.
    }
  }

  const openProfile = async (res) => {
    const student = res.student
    if (!student) return
    setProfile({ ...res, student })
    setNcCount(Number(res.ncCount) || 0)
    setFields({
      rollNo: student.rollNo,
      name: student.name,
      classLabel: classLabelOfStudent(student),
    })
    setPhase('profile')
    setStatus('')
    setCandidates([])
    // The student's live NC count.
    try {
      const section = await api.ncSectionStudents(date, student.grade, student.section)
      const mine = (section.students || []).find((row) => row.rollNo === student.rollNo)
      if (mine) setNcCount(Number(mine.ncCount) || 0)
    } catch {
      // The profile still opens with the count it already had.
    }
    // The school's lists are loaded once per dialog; a failed load is retried
    // from the profile's own Retry button.
    if (settingsState !== 'ready') await loadSettings()
  }

  const find = async (rawRoll, name = fields.name) => {
    const rollNo = String(rawRoll || '').trim().toUpperCase()
    if (!rollNo) {
      setError('Type the roll number from the card.')
      return
    }
    setBusy('find')
    setError('')
    setCandidates([])
    try {
      const res = await api.student(rollNo)
      await openProfile(res)
    } catch {
      const list = await searchByName(name)
      if (list.length) {
        setCandidates(list)
        setError(`${rollNo} is not on the master roster. Pick the student the name matches.`)
      } else {
        setError(`${rollNo} is not on the master roster. Check the card and try again.`)
      }
    } finally {
      setBusy('')
    }
  }

  const retryCamera = () => {
    setError('')
    setScanned([])
    setNotice('')
    setPhase('camera')
    setCameraKey((key) => key + 1)
    setStatus('Hold the ID card in the frame and tap Scan card.')
  }

  const result = (message) => {
    setNotice(message)
    onDone(message)
  }

  const giveNc = async () => {
    if (!profile) return
    const count = Math.max(1, Math.round(Number(giveCount) || 1))
    setBusy('give')
    setError('')
    try {
      const res = await api.giveNcStudent({
        date,
        rollNo: profile.student.rollNo,
        count,
        reason: giveReason.trim(),
      })
      setNcCount(Number(res.ncCount) || ncCount + count)
      result(`${count} NC${count === 1 ? '' : 's'} given to ${profile.student.name}.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const reduceNc = async () => {
    if (!profile) return
    const count = Math.max(1, Math.round(Number(reduceCount) || 1))
    setBusy('reduce')
    setError('')
    try {
      const res = await api.reduceNc({
        date,
        grade: profile.student.grade,
        section: profile.student.section,
        rollNo: profile.student.rollNo,
        count,
      })
      setNcCount(Number(res.remaining) || 0)
      setReduceCount('1')
      result(`${count} NC${count === 1 ? '' : 's'} reduced for ${profile.student.name}.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const addExit = async () => {
    if (!profile) return
    if (settingsState !== 'ready') {
      setError('The Settings list is not loaded, so nothing was sent. Retry it first.')
      return
    }
    if (!exitReason || !settings.exitReasons.includes(exitReason)) {
      setError('Choose a reason from the Settings list.')
      return
    }
    if (!exitUntilResolved && !exitEndDate) {
      setError('Set an end date or choose Until resolved.')
      return
    }
    setBusy('exit')
    setError('')
    try {
      await api.addExitRestriction({
        date,
        rollNo: profile.student.rollNo,
        reason: exitReason,
        untilResolved: exitUntilResolved,
        endDate: exitUntilResolved ? null : exitEndDate,
      })
      result(
        `Exit restriction on ${profile.student.name}: ${exitReason}` +
          (exitUntilResolved ? ' (until resolved).' : ` until ${exitEndDate}.`)
      )
      await reloadProfile()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const toggleSubject = (subject) =>
    setEntrySubjects((current) =>
      current.includes(subject)
        ? current.filter((item) => item !== subject)
        : [...current, subject]
    )

  const addEntry = async () => {
    if (!profile) return
    if (settingsState !== 'ready') {
      setError('The Settings list is not loaded, so nothing was sent. Retry it first.')
      return
    }
    if (entrySubjects.length === 0) {
      setError('Tick at least one pending subject.')
      return
    }
    if (entrySubjects.some((subject) => !settings.entrySubjects.includes(subject))) {
      setError('Pick the pending subjects from the Settings list.')
      return
    }
    setBusy('entry')
    setError('')
    try {
      await api.addEntryRestriction({
        date,
        rollNo: profile.student.rollNo,
        subjects: entrySubjects,
      })
      result(`Entry restriction on ${profile.student.name}: ${entrySubjects.join(', ')}.`)
      setEntrySubjects([])
      await reloadProfile()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const student = profile?.student || null
  const initials = student
    ? String(student.name || '')
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0])
        .join('')
    : ''
  const activeRestrictions = profile?.activeRestrictions || []

  return (
    <div className="de-modal" role="presentation" onClick={onClose}>
      <div
        className="de-dialog de-scan"
        role="dialog"
        aria-modal="true"
        aria-label="Scan student ID card"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="de-dialog-head">
          <h3>Scan student ID card</h3>
          <button type="button" className="de-dialog-close" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>

        {notice ? <div className="de-notice">{notice}</div> : null}
        {error ? <p className="de-dialog-sub is-alert">{error}</p> : null}

        {phase === 'camera' ? (
          <>
            <div className="de-scan-stage">
              <video ref={videoRef} className="de-scan-video" playsInline autoPlay muted />
              {!ready ? (
                <p className="de-scan-hint">
                  {blocked
                    ? 'The camera is not available here. Allow camera access, or use a photo of the card.'
                    : 'Starting the camera…'}
                </p>
              ) : null}
            </div>
            <p className="de-dialog-sub">{status}</p>
            <div className="de-dialog-actions">
              <label className="de-btn">
                Use a photo
                <input type="file" accept="image/*" hidden onChange={pickPhoto} />
              </label>
              <button type="button" className="de-btn" onClick={() => manualEntry()}>
                Type roll no.
              </button>
              <button type="button" className="de-btn is-primary" disabled={!ready} onClick={scan}>
                Scan card
              </button>
            </div>
          </>
        ) : null}

        {phase === 'reading' ? (
          <>
            <div className="de-scan-stage">
              <p className="de-scan-hint">{status}</p>
            </div>
            <div className="de-dialog-actions">
              <button type="button" className="de-btn" onClick={retryCamera}>
                Cancel reading
              </button>
            </div>
          </>
        ) : null}

        {phase === 'review' ? (
          <>
            <p className="de-dialog-sub">{status}</p>
            <div className="de-scan-fields">
              <label>
                Roll no.
                <input
                  className="de-input"
                  value={fields.rollNo}
                  placeholder="26A141"
                  autoFocus
                  onChange={(event) =>
                    setFields((current) => ({ ...current, rollNo: event.target.value.toUpperCase() }))
                  }
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') find(fields.rollNo, fields.name)
                  }}
                />
              </label>
              <label>
                Name
                <input
                  className="de-input"
                  value={fields.name}
                  onChange={(event) => setFields((current) => ({ ...current, name: event.target.value }))}
                />
              </label>
              <label>
                Class
                <input
                  className="de-input"
                  value={fields.classLabel}
                  onChange={(event) =>
                    setFields((current) => ({ ...current, classLabel: event.target.value.toUpperCase() }))
                  }
                />
              </label>
            </div>

            {candidates.length ? (
              <ul className="de-repeat-list">
                {candidates.map((candidate) => (
                  <li key={candidate.rollNo}>
                    <button
                      type="button"
                      className="de-btn"
                      onClick={() => find(candidate.rollNo, '')}
                    >
                      {candidate.name} · {candidate.rollNo} ·{' '}
                      {classLabelOfStudent(candidate)}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {scanned.length ? (
              <pre className="de-scan-text">{scanned.join('\n')}</pre>
            ) : null}

            <div className="de-dialog-actions">
              <button type="button" className="de-btn" onClick={retryCamera}>
                Scan again
              </button>
              <button
                type="button"
                className="de-btn is-primary"
                disabled={busy === 'find'}
                onClick={() => find(fields.rollNo, fields.name)}
              >
                {busy === 'find' ? 'Finding…' : 'Find student'}
              </button>
            </div>
          </>
        ) : null}

        {phase === 'profile' && student ? (
          <>
            <div className="de-scan-profile">
              <span className="de-scan-avatar" aria-hidden="true">
                {initials}
              </span>
              <div>
                <h4>{student.name}</h4>
                <p>
                  {student.rollNo} · {fields.classLabel} · {ncCount} NC
                  {ncCount === 1 ? '' : 's'}
                </p>
                <p className="de-scan-restrictions">
                  {activeRestrictions.length
                    ? activeRestrictions
                        .slice(0, 3)
                        .map(
                          (row) =>
                            `${row.date}: ${row.restrictionType === 'exit' ? 'Exit' : 'Entry'} · ${
                              row.restrictionReason || 'restriction'
                            }`
                        )
                        .join(' · ')
                    : 'No active restrictions.'}
                </p>
              </div>
            </div>

            <div className="de-scan-action">
              <h5>Give NC</h5>
              <div className="de-scan-row">
                <input
                  className="de-input is-count"
                  type="number"
                  min="1"
                  step="1"
                  aria-label="Number of NCs to give"
                  value={giveCount}
                  onChange={(event) => setGiveCount(event.target.value)}
                />
                <input
                  className="de-input"
                  placeholder="Reason (optional)"
                  aria-label="Reason for the NC"
                  value={giveReason}
                  onChange={(event) => setGiveReason(event.target.value)}
                />
                <button
                  type="button"
                  className="de-btn"
                  disabled={busy === 'give'}
                  onClick={giveNc}
                >
                  {busy === 'give' ? 'Saving…' : 'Give NC'}
                </button>
              </div>
            </div>

            <div className="de-scan-action">
              <h5>Reduce NC</h5>
              <div className="de-scan-row">
                <input
                  className="de-input is-count"
                  type="number"
                  min="1"
                  max={Math.max(1, ncCount)}
                  step="1"
                  aria-label="Number of NCs to reduce"
                  disabled={ncCount < 1}
                  value={reduceCount}
                  onChange={(event) => setReduceCount(event.target.value)}
                />
                <button
                  type="button"
                  className="de-btn"
                  disabled={ncCount < 1 || busy === 'reduce'}
                  onClick={reduceNc}
                >
                  {busy === 'reduce' ? 'Saving…' : 'Reduce'}
                </button>
                <span className="de-repeat-meta">
                  {ncCount < 1
                    ? 'No NCs to reduce.'
                    : `${ncCount} NC${ncCount === 1 ? '' : 's'} on this student.`}
                </span>
              </div>
            </div>

            <div className="de-scan-action">
              <h5>Exit restriction</h5>
              {settingsState === 'ready' ? (
                <div className="de-scan-row">
                  <select
                    className="de-input"
                    aria-label="Reason for the exit restriction"
                    value={exitReason}
                    onChange={(event) => setExitReason(event.target.value)}
                  >
                    {settings.exitReasons.map((reason) => (
                      <option key={reason} value={reason}>
                        {reason}
                      </option>
                    ))}
                  </select>
                  <label className="de-scan-check">
                    <input
                      type="checkbox"
                      checked={exitUntilResolved}
                      onChange={(event) => setExitUntilResolved(event.target.checked)}
                    />
                    Until resolved
                  </label>
                  {!exitUntilResolved ? (
                    <input
                      className="de-input"
                      type="date"
                      aria-label="Exit restriction end date"
                      value={exitEndDate}
                      onChange={(event) => setExitEndDate(event.target.value)}
                    />
                  ) : null}
                  <button
                    type="button"
                    className="de-btn"
                    disabled={busy === 'exit'}
                    onClick={addExit}
                  >
                    {busy === 'exit' ? 'Saving…' : 'Give exit restriction'}
                  </button>
                </div>
              ) : (
                <SettingsMissing
                  state={settingsState}
                  onRetry={loadSettings}
                  what="exit reasons"
                />
              )}
            </div>

            <div className="de-scan-action">
              <h5>Entry restriction</h5>
              {settingsState === 'ready' ? (
                <>
                  <div className="de-scan-chips">
                    {settings.entrySubjects.map((subject) => (
                      <label
                        key={subject}
                        className={`de-scan-chip${entrySubjects.includes(subject) ? ' is-on' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={entrySubjects.includes(subject)}
                          onChange={() => toggleSubject(subject)}
                        />
                        {subject}
                      </label>
                    ))}
                  </div>
                  <div className="de-scan-row">
                    <button
                      type="button"
                      className="de-btn"
                      disabled={busy === 'entry'}
                      onClick={addEntry}
                    >
                      {busy === 'entry' ? 'Saving…' : 'Give entry restriction'}
                    </button>
                  </div>
                </>
              ) : (
                <SettingsMissing
                  state={settingsState}
                  onRetry={loadSettings}
                  what="pending subjects"
                />
              )}
            </div>

            <div className="de-dialog-actions">
              <button type="button" className="de-btn" onClick={retryCamera}>
                Scan another card
              </button>
              <button type="button" className="de-btn is-primary" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}
