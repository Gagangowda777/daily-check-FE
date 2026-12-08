import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../../lib/api.js'
import { PhotoComposer } from '../../components/AnnouncementBoard.jsx'
import { pictureFromFile } from '../../lib/photo.js'
import CameraShot from '../../components/CameraShot.jsx'
import './admintracking.css'

// Read tracking for the admin desk. One sheet lists every class for the
// chosen board post: whether it was opened, the date and time, and the proof
// that class uploaded. A broadcast behaves exactly like an announcement,
// except the class leader uploads a screenshot instead of a class picture.

const FILTERS = [
  { id: 'all', label: 'All classes' },
  { id: 'viewed', label: 'Viewed' },
  { id: 'pending', label: 'Not viewed' },
]

const todayIso = () => new Date().toLocaleDateString('en-CA')

const formatDay = (iso) => {
  if (!iso) return ''
  const when = new Date(`${iso}T00:00:00`)
  return Number.isNaN(when.getTime())
    ? iso
    : when.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

const statusLabel = { viewed: 'Viewed', pending: 'Not viewed' }

const classLabelFor = (uploader) =>
  `${uploader.grade === 'PU1' ? '11' : '12'}${uploader.section}`

const MAX_OWN_FILES = 8

export default function AdminTracking({
  fixedKind = '',
  showTypeTabs = true,
  announcementUploader = null,
  broadcastUploader = null,
  selectedSections = [],
  canPostAnnouncement = false,
  canPostBroadcast = false,
}) {
  const [sources, setSources] = useState({ key: '', broadcasts: [], announcements: [] })
  const [innerKind, setInnerKind] = useState('broadcast')
  const kind = fixedKind || innerKind
  const broadcast = kind === 'broadcast'
  // True when a class leader is reading the sheet; the uploader object itself
  // is rebuilt on every render, so only this flag is tracked.
  const leaderView = Boolean(announcementUploader || broadcastUploader)
  const [pickedId, setPickedId] = useState('')
  // Posts are shown one day at a time, starting from today; the date field
  // is how an older day is reached.
  const [announcementDate, setAnnouncementDate] = useState('')
  const [table, setTable] = useState({ key: '', data: null })
  const [filter, setFilter] = useState('all')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [uploadNotice, setUploadNotice] = useState('')
  const [uploadVersion, setUploadVersion] = useState(0)
  const [sourcesVersion, setSourcesVersion] = useState(0)
  const [compose, setCompose] = useState(false)
  // The class leader's own proof for the picked post.
  const [ownDraft, setOwnDraft] = useState({ key: '', images: [] })
  const [camera, setCamera] = useState(false)
  const [savingPhoto, setSavingPhoto] = useState(false)
  const fileInput = useRef(null)
  const viewedPosts = useRef(new Set())

  useEffect(() => {
    let alive = true
    // A fixed tab only needs its own source. The admin desk keeps both lists
    // available while its internal type tabs switch.
    const needBroadcasts = fixedKind !== 'announcement'
    const needAnnouncements = fixedKind !== 'broadcast'
    Promise.all([
      needBroadcasts ? api.broadcasts() : Promise.resolve({ announcements: [] }),
      needAnnouncements ? api.announcements() : Promise.resolve({ announcements: [] }),
    ])
      .then(([board, announcements]) => {
        if (!alive) return
        setSources({
          key: 'sources',
          broadcasts: board.announcements || [],
          announcements: announcements.announcements || [],
        })
        setError('')
      })
      .catch((err) => {
        if (alive) setError(err.message)
      })
    return () => {
      alive = false
    }
  }, [fixedKind, sourcesVersion])

  const options = broadcast ? sources.broadcasts : sources.announcements
  // Only the posts published on the chosen day are offered; a new day starts
  // from that day's newest post.
  const today = todayIso()
  const shownDate = announcementDate || today
  const dayOptions = options.filter((item) => (item.date || '') === shownDate)
  // A stored choice only sticks while it still exists on this tab; otherwise
  // the newest real post is shown, never a placeholder.
  const pickedItem =
    dayOptions.find((item) => item.id === pickedId) || dayOptions[0] || null
  const trackingKey = pickedItem ? `${kind}:${pickedItem.id}` : ''

  useEffect(() => {
    if (!pickedItem) return
    let alive = true

    // A class leader opening the post on the board has read it, so the admin
    // sheet records the class as having viewed it.
    const shouldMarkViewed = leaderView && !viewedPosts.current.has(trackingKey)
    if (shouldMarkViewed) viewedPosts.current.add(trackingKey)
    const read = shouldMarkViewed
      ? api.viewAnnouncement(pickedItem.id).catch(() => null)
      : Promise.resolve(null)

    read
      .then(() => api.adminTracking({ kind, id: pickedItem.id }))
      .then((data) => {
        if (alive) {
          setTable({ key: `${kind}:${pickedItem.id}`, data })
          setError('')
        }
      })
      .catch((err) => {
        if (alive) {
          setTable({ key: `${kind}:${pickedItem.id}`, data: null })
          setError(err.message)
        }
      })
    return () => {
      alive = false
    }
  }, [trackingKey, kind, pickedItem, uploadVersion, leaderView])

  const loading = Boolean(pickedItem) && table.key !== trackingKey
  const data = table.key === trackingKey ? table.data : null
  const summary = data?.summary || null

  const myLabel = announcementUploader
    ? classLabelFor(announcementUploader)
    : broadcastUploader
      ? classLabelFor(broadcastUploader)
      : ''
  const myEmail = announcementUploader?.email || broadcastUploader?.email || ''

  const visible = useMemo(() => {
    const needle = text.trim().toLowerCase()
    return (data?.rows || []).filter((row) => {
      // A class leader reads only their own class, never the rest of the
      // roster the admin desk tracks.
      if (myLabel && row.label !== myLabel) return false
      if (
        selectedSections.length &&
        !selectedSections.includes(`${row.grade}:${row.section}`)
      ) return false
      if (filter === 'viewed' && row.status !== 'viewed') return false
      if (filter === 'pending' && row.status !== 'pending') return false
      if (!needle) return true
      return `${row.label} ${row.leader}`.toLowerCase().includes(needle)
    })
  }, [data, filter, text, myLabel, selectedSections])

  // Only the admin desk starts a new post. A class leader adds the proof for
  // a post that already exists.
  const canPost = broadcast ? Boolean(canPostBroadcast) : Boolean(canPostAnnouncement)
  // The admin desk writes the post; class leaders add proof files below.
  const textComposer = canPost && !leaderView

  // The class leader's row is the only editable one. The draft belongs to one
  // post, so switching the picker never carries the chosen files over to
  // another post. A class can send several files for the same post.
  const ownKey = `${trackingKey}:${myLabel}`
  const proofDrafts = ownDraft.key === ownKey ? ownDraft.images : []
  const setProofDrafts = (images) => setOwnDraft({ key: ownKey, images })
  const ownProofOwner = (email) =>
    Boolean(myEmail && email && myEmail.toLowerCase() === email.toLowerCase())

  useEffect(() => {
    if (!leaderView) return undefined
    const timer = window.setInterval(
      () => setUploadVersion((value) => value + 1),
      10000
    )
    return () => window.clearInterval(timer)
  }, [leaderView])

  const saveOwnProof = async () => {
    if (!pickedItem) return
    if (proofDrafts.length === 0) {
      setError(broadcast ? 'Choose a screenshot first.' : 'Take or choose a photo first.')
      return
    }

    setSavingPhoto(true)
    setError('')
    setUploadNotice('')
    try {
      if (broadcast) {
        await api.uploadBroadcastScreenshot(pickedItem.id, { images: proofDrafts })
      } else {
        await api.uploadAnnouncementPhoto(pickedItem.id, { images: proofDrafts })
      }
      setUploadVersion((value) => value + 1)
      setProofDrafts([])
      setUploadNotice(
        `${proofDrafts.length} ${broadcast ? 'screenshot' : 'photo'}${
          proofDrafts.length === 1 ? '' : 's'
        } saved for ${myLabel}.`
      )
    } catch (err) {
      setError(err.message)
      setUploadVersion((value) => value + 1)
    } finally {
      setSavingPhoto(false)
    }
  }

  // A broadcast is proved with a screenshot picked from the device; a class
  // picture for an announcement can also be taken with the camera.
  const chooseScreenshot = async (event) => {
    const incoming = [...(event.target.files || [])]
    event.target.value = ''
    if (incoming.length === 0) return
    if (incoming.some((file) => !/^image\/(jpeg|png|webp|gif)$/i.test(file.type))) {
      setError('Use JPG, PNG, WEBP or GIF images.')
      return
    }
    try {
      const next = [...proofDrafts]
      for (const file of incoming) {
        if (next.length >= MAX_OWN_FILES) break
        next.push(await pictureFromFile(file))
      }
      setProofDrafts(next)
      setUploadNotice('')
      setError(
        proofDrafts.length + incoming.length > MAX_OWN_FILES
          ? `Add up to ${MAX_OWN_FILES} screenshots at a time.`
          : ''
      )
    } catch (err) {
      setError(err.message)
    }
  }

  const postPublished = (announcement) => {
    setCompose(false)
    setSources((prev) =>
      broadcast
        ? { ...prev, broadcasts: [announcement, ...prev.broadcasts] }
        : { ...prev, announcements: [announcement, ...prev.announcements] }
    )
    setAnnouncementDate(announcement.date || todayIso())
    setPickedId(announcement.id)
    setSourcesVersion((value) => value + 1)
    setUploadNotice(
      broadcast
        ? 'Broadcast posted. The class leader can add the screenshot now.'
        : 'Announcement posted. The class leader can add the photo now.'
    )
  }

  return (
    <div className="trk-wrap">
      <section className="trk-bar">
        {showTypeTabs ? (
          <div className="trk-tabs" role="tablist" aria-label="Tracking type">
            {[
              { id: 'broadcast', label: 'Broadcast' },
              { id: 'announcement', label: 'Announcement' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={kind === tab.id}
                className={`trk-tab${kind === tab.id ? ' is-active' : ''}`}
                onClick={() => setInnerKind(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="trk-day">
          <label className="trk-date">
            <span>{broadcast ? 'Broadcasts on' : 'Announcements on'}</span>
            <input
              type="date"
              value={shownDate}
              max={today}
              aria-label={broadcast ? 'Broadcast date' : 'Announcement date'}
              onChange={(event) => {
                setAnnouncementDate(event.target.value || today)
                setPickedId('')
              }}
            />
          </label>

          {dayOptions.length > 1 ? (
            <label className="trk-picker trk-day-picker">
              <span>Posted at</span>
              <select
                value={pickedItem?.id || ''}
                onChange={(event) => setPickedId(event.target.value)}
              >
                {dayOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {`${item.atIst} · ${item.title || (broadcast ? 'Broadcast' : 'Announcement')}`}
                  </option>
                ))}
              </select>
            </label>
          ) : dayOptions.length === 1 ? (
            <span className="trk-day-title">
              {pickedItem.title || (broadcast ? 'Broadcast' : 'Announcement')}
              {pickedItem.atIst ? ` · ${pickedItem.atIst} IST` : ''}
            </span>
          ) : (
            <span className="trk-day-empty">
              {broadcast ? 'No broadcasts posted on this date' : 'No announcements posted on this date'}
            </span>
          )}
        </div>

        {canPost ? (
          <button
            type="button"
            className="trk-new"
            onClick={() => {
              setError('')
              setUploadNotice('')
              setCompose(true)
            }}
          >
            <span aria-hidden="true">+</span> {broadcast ? 'New broadcast' : 'New announcement'}
          </button>
        ) : null}
      </section>

      {error ? <div className="banner">{error}</div> : null}
      {uploadNotice ? (
        <p className="trk-upload-notice" role="status">
          {uploadNotice}
        </p>
      ) : null}

      {/* The class leader reads one row — their own class — so the filter
          pills, the summary chips and the search stay with the admin desk. */}
      {!myLabel ? (
        <section className="trk-tools">
          <div className="trk-filters" role="group" aria-label="Filter classes">
            {FILTERS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`trk-filter${filter === option.id ? ' is-active' : ''}`}
                onClick={() => setFilter(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>

          {summary ? (
            <div className="trk-summary">
              <span className="trk-chip is-viewed">
                {summary.viewed} of {summary.total} classes viewed
              </span>
              <span className="trk-chip is-pending">{summary.pending} not viewed</span>
              <span className="trk-chip">
                {summary.photos} {broadcast ? 'screenshot' : 'photo'} uploaded
              </span>
            </div>
          ) : null}

          <input
            className="trk-search"
            type="search"
            value={text}
            placeholder="Search class or class leader"
            aria-label="Search class or class leader"
            onChange={(event) => setText(event.target.value)}
          />
        </section>
      ) : null}

      <section className="trk-sheet" aria-live="polite">
        <table className="trk-table">
          <thead>
            <tr>
              <th className="trk-sno-head">S.No</th>
              <th>Class / Name</th>
              <th>View status / Timeline</th>
              <th>{broadcast ? 'Uploaded screenshot' : 'Uploaded photo'}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={4} className="trk-empty">
                  Loading classes…
                </td>
              </tr>
            ) : visible.length === 0 ? (
              <tr>
                <td colSpan={4} className="trk-empty">
                  {pickedItem
                    ? filter === 'all' && !text.trim()
                      ? 'No classes on the roster yet.'
                      : 'No classes match this filter.'
                    : broadcast
                      ? 'No broadcasts yet.'
                      : 'No announcements posted on this date.'}
                </td>
              </tr>
            ) : (
              visible.map((row) => (
                <tr key={`${row.grade}-${row.section}`} className={`is-${row.status}`}>
                  <td className="trk-sno">{row.sno}</td>
                  <td className="trk-class">
                    <strong>{row.label}</strong>
                    {row.leader ? <span>Class leader · {row.leader}</span> : null}
                  </td>
                  <td>
                    <span className={`trk-status is-${row.status}`}>{statusLabel[row.status]}</span>
                    {row.status === 'viewed' ? (
                      <span className="trk-when">
                        {formatDay(row.viewedDate)}
                        {row.viewedTime ? ` · ${row.viewedTime} IST` : ''}
                        {row.viewedBy ? ` · opened by ${row.viewedBy}` : ''}
                      </span>
                    ) : null}
                  </td>
                  <td className="trk-photo">
                    {row.photoUrls?.length ? (
                      <>
                        <span className="trk-photo-links">
                          {row.photoUrls.map((url, index) => (
                            <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                              {row.photoUrls.length > 1
                                ? `Open ${broadcast ? 'screenshot' : 'photo'} ${index + 1}`
                                : `Open ${broadcast ? 'screenshot' : 'photo'}`}
                            </a>
                          ))}
                        </span>
                        {row.photoAt ? (
                          <span>
                            Uploaded {row.photoAt} IST
                            {row.photoBy ? ` · by ${row.photoBy}` : ''}
                            {row.photoByEmail ? ` (${row.photoByEmail})` : ''}
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <span>{broadcast ? 'No screenshot' : 'No photo'}</span>
                    )}

                    {leaderView &&
                    pickedItem &&
                    row.label === myLabel &&
                    row.photoByEmail &&
                    !ownProofOwner(row.photoByEmail) ? (
                      <span className="trk-own-ready">
                        {row.photoUrl ? 'Action completed' : 'Upload in progress'} by{' '}
                        {row.photoByEmail}. This class can view the proof.
                      </span>
                    ) : null}
                    {leaderView &&
                    pickedItem &&
                    row.label === myLabel &&
                    row.photoUrl &&
                    !row.photoByEmail ? (
                      <span className="trk-own-ready">
                        Proof already submitted. This class can view it.
                      </span>
                    ) : null}

                    {leaderView && pickedItem && row.label === myLabel &&
                    ((!row.photoByEmail && !row.photoUrl) ||
                      ownProofOwner(row.photoByEmail)) ? (
                      <div className="trk-own">
                        <div className="trk-own-actions">
                          {broadcast ? (
                            <button
                              type="button"
                              className="trk-upload"
                              disabled={savingPhoto}
                              onClick={() => {
                                setError('')
                                fileInput.current?.click()
                              }}
                            >
                              Choose screenshot
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="trk-upload"
                              disabled={savingPhoto}
                              onClick={() => {
                                setError('')
                                setCamera(true)
                              }}
                            >
                              Take photo
                            </button>
                          )}
                          <input
                            ref={fileInput}
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            multiple
                            hidden
                            onChange={chooseScreenshot}
                          />
                        </div>
                        {proofDrafts.length ? (
                          <div className="trk-own-actions">
                            <span className="trk-own-ready">
                              {proofDrafts.length} {broadcast ? 'screenshot' : 'photo'}
                              {proofDrafts.length === 1 ? '' : 's'} ready
                            </span>
                            <button
                              type="button"
                              className="trk-own-save"
                              disabled={savingPhoto}
                              onClick={saveOwnProof}
                            >
                              {savingPhoto ? 'Saving…' : `Save ${broadcast ? 'screenshot' : 'photos'}`}
                            </button>
                            <button
                              type="button"
                              className="tap is-quiet"
                              disabled={savingPhoto}
                              onClick={() => setProofDrafts([])}
                            >
                              Clear
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      {compose && canPost ? (
        broadcast ? (
          <TextComposer kind={kind} onClose={() => setCompose(false)} onPosted={postPublished} />
        ) : textComposer ? (
          <TextComposer
            kind={kind}
            onClose={() => setCompose(false)}
            onPosted={postPublished}
          />
        ) : (
          <PhotoComposer onClose={() => setCompose(false)} onPosted={postPublished} />
        )
      ) : null}

      {camera ? (
        <CameraShot
          onClose={() => setCamera(false)}
          onShot={(image) => {
            setProofDrafts([...proofDrafts, image].slice(0, MAX_OWN_FILES))
            setError('')
            setCamera(false)
          }}
        />
      ) : null}
    </div>
  )
}

// The admin desk writes the post itself: a title and an optional
// description. The proof comes later from the class leader's inbox — a class
// picture for an announcement, a screenshot for a broadcast.
function TextComposer({ kind = 'announcement', onClose, onPosted }) {
  const broadcast = kind === 'broadcast'
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const post = async () => {
    if (!title.trim()) {
      setError(`Give the ${broadcast ? 'broadcast' : 'announcement'} a title.`)
      return
    }
    setBusy(true)
    setError('')
    try {
      const payload = broadcast
        ? await api.postBroadcast({
            title: title.trim(),
            description: description.trim(),
          })
        : await api.postAnnouncement({
            title: title.trim(),
            description: description.trim(),
          })
      onPosted(payload.announcement)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ann-modal" role="presentation" onClick={onClose}>
      <div
        className="ann-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={broadcast ? 'New broadcast' : 'New announcement'}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ann-dialog-head">
          <h3>{broadcast ? 'New broadcast' : 'New announcement'}</h3>
          <button type="button" className="ghost-button" onClick={onClose}>
            Close
          </button>
        </div>

        <label className="ann-field">
          <span>Title</span>
          <input
            type="text"
            maxLength="140"
            placeholder={
              broadcast ? 'What is this broadcast about?' : 'What is this announcement about?'
            }
            value={title}
            onChange={(event) => {
              setTitle(event.target.value)
              setError('')
            }}
          />
        </label>

        <label className="ann-field">
          <span>Description (optional)</span>
          <textarea
            rows="4"
            maxLength="1000"
            placeholder="Add any detail the class leaders need."
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>

        <p className="ann-help">
          The class leader adds the {broadcast ? 'screenshot' : 'photo'} for this{' '}
          {broadcast ? 'broadcast' : 'announcement'} from their inbox.
        </p>

        {error ? <p className="ann-error">{error}</p> : null}

        <div className="ann-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="ann-open" onClick={post} disabled={busy}>
            {busy ? 'Posting…' : broadcast ? 'Post broadcast' : 'Post announcement'}
          </button>
        </div>
      </div>
    </div>
  )
}
