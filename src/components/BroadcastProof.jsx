import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { pictureFromFile } from '../lib/photo.js'
import CameraShot from './CameraShot.jsx'
import '../pages/admin/admintracking.css'
import './archive.css'

// The broadcast proof is daily: every class leader uploads one photo and one
// screenshot of the broadcast thread, and every dashboard that shows the
// broadcast sees them. The photo and the screenshot are deleted after 30 days;
// the broadcast message itself stays.
const SLOTS = [
  { id: 'photo', label: 'photo' },
  { id: 'screenshot', label: 'screenshot' },
]

const when = (value) => {
  if (!value) return ''
  const date = new Date(String(value).includes('T') ? value : `${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function BroadcastProof({ uploader = null }) {
  const [state, setState] = useState({ key: '', date: '', proofs: [], mine: null })
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState('')
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const inputs = useRef(null)

  useEffect(() => {
    let alive = true
    api
      .broadcastProofs()
      .then((payload) => {
        if (!alive) return
        setState({
          key: `proofs:${version}`,
          date: payload.date || '',
          proofs: payload.proofs || [],
          mine: payload.mine || null,
        })
        setError('')
      })
      .catch((err) => {
        if (alive) setError(err.message)
      })
    return () => {
      alive = false
    }
  }, [version])

  const loading = state.key !== `proofs:${version}`

  const upload = async (kind, image) => {
    setBusy(kind)
    setError('')
    setNotice('')
    try {
      await api.uploadBroadcastProof({ kind, image })
      setVersion((value) => value + 1)
      setNotice(
        `${kind === 'photo' ? 'Photo' : 'Screenshot'} saved for ${when(state.date) || 'today'}.`
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const choose = async (kind, event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!/^image\/(jpeg|png|webp|gif)$/i.test(file.type)) {
      setError('Use a JPG, PNG, WEBP or GIF image.')
      return
    }
    try {
      await upload(kind, await pictureFromFile(file))
    } catch (err) {
      setError(err.message)
    }
  }

  // A class with nothing yet still gets its own row, so the leader can send
  // the first photo before any row exists for the day.
  const rows = [...state.proofs]
  if (state.mine && !rows.some((row) => row.label === state.mine)) {
    rows.push({ label: state.mine, photo: null, screenshot: null })
  }

  // Both the photo taken with the camera and the screenshot picked from the
  // device land in the class's Screenshot cell.
  const cell = (row) => {
    const own = Boolean(state.mine) && row.label === state.mine
    const uploaded = SLOTS.map((slot) => ({ slot, entry: row[slot.id] })).filter(
      (item) => item.entry
    )
    return (
      <td className="bp-cell">
        {uploaded.length === 0 ? (
          <span className="bp-meta">Not uploaded</span>
        ) : (
          <div className="bp-files">
            {uploaded.map(({ slot, entry }) => (
              <div key={slot.id} className="bp-file">
                <a
                  className="bp-link"
                  href={entry.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open {slot.label}
                </a>
                <span className="bp-meta">
                  Uploaded {entry.at} IST
                  {entry.by ? ` · by ${entry.by}` : ''}
                </span>
              </div>
            ))}
          </div>
        )}
        {own ? (
          <div className="bp-own">
            <div className="trk-own-actions">
              <button
                type="button"
                className="trk-upload"
                disabled={busy === 'photo'}
                onClick={() => setCamera(true)}
              >
                Take photo
              </button>
              <button
                type="button"
                className="trk-upload"
                disabled={busy === 'screenshot'}
                onClick={() => inputs.current?.click()}
              >
                Upload screenshot
              </button>
            </div>
            <input
              ref={inputs}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              hidden
              onChange={(event) => choose('screenshot', event)}
            />
            {busy ? <span className="bp-meta">Uploading {busy}…</span> : null}
          </div>
        ) : null}
      </td>
    )
  }

  return (
    <section className="bp-wrap">
      {error ? <div className="banner">{error}</div> : null}
      {notice ? (
        <p className="trk-upload-notice" role="status">
          {notice}
        </p>
      ) : null}

      <div className="ar-head">
        <h2>Today’s broadcast proof{uploader ? ` · ${state.mine || ''}` : ''}</h2>
        <p>
          Every class leader uploads one photo and one screenshot of the broadcast
          thread each day, with the camera or from the device. They stay for 30 days,
          then the photo and the screenshot are deleted; the broadcast message stays.
        </p>
      </div>

      <section className="trk-sheet" aria-live="polite">
        <table className="trk-table">
          <thead>
            <tr>
              <th className="trk-sno-head">Sl.no</th>
              <th>Class</th>
              <th>Screenshot</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={3} className="trk-empty">
                  Loading today’s broadcast proof…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={3} className="trk-empty">
                  No class has uploaded the broadcast photo and screenshot yet today.
                </td>
              </tr>
            ) : (
              rows.map((row, index) => (
                <tr key={row.label}>
                  <td className="trk-sno">{index + 1}</td>
                  <td>{row.label}</td>
                  {cell(row)}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      {camera ? (
        <CameraShot
          title="Take the broadcast photo"
          onClose={() => setCamera(false)}
          onShot={(image) => {
            setCamera(false)
            upload('photo', image)
          }}
        />
      ) : null}
    </section>
  )
}
