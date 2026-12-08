import { useEffect, useRef, useState } from 'react'

const SIDEBAR_STORAGE_KEY = 'dailycheck.sidebarHidden'

const initialsFor = (name = '') =>
  name
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || '-'

const PORTAL_META = {
  superadmin: { portal: 'Super Admin', code: 'SUPER ADMIN' },
  admin: { portal: 'Admin Portal', code: 'ADMIN' },
  teacher: { portal: 'Faculty Portal', code: 'TEACHER' },
  leader: { portal: 'Class Leader', code: 'LEADER' },
  transport: { portal: 'Transport Desk', code: 'TRANSPORT' },
  gate: { portal: 'Gate Security', code: 'SECURITY' },
  disciplinary: { portal: 'Discipline Desk', code: 'DISCIPLINE' },
}

const NAV_SUBTITLES = {
  'data-entry': 'Daily sheets & records',
  'extra-report': 'Extra class tracking',
  inbox: 'Chats & announcements',
  approvals: 'Sign off daily sections',
  transport: 'Routes & late cut-offs',
  students: 'Master campus roster',
  overview: 'Section at a glance',
  attendance: 'Present, absent & late',
  'admin-data': 'Review uploaded rows',
  buses: 'Late bus arrivals',
  nc: 'NC count & NE status',
  register: 'Daily class register',
  exit: 'Active exit holds',
  entry: 'Pending entry checks',
  trend: 'Multi-day summary',
  routes: 'Live bus arrival log',
  manage: 'Cut-offs & riders',
  'extra-class': 'After-school ER sheet',
  approval: 'Turned-up status & IDs',
  check: 'Roll lookup & pass check',
  passes: 'Approved departures',
  watchlist: 'Blocked exits',
  logs: 'Campus movement log',
}

const resolvePortalMeta = ({ nav = [], crumb = '', user }) => {
  const firstHref = String(nav[0]?.href || '').replace(/^#\/?/, '')
  const area = firstHref.split('/')[0].toLowerCase()
  if (PORTAL_META[area]) return { key: area, ...PORTAL_META[area] }

  const text = `${crumb} ${user?.role || ''} ${user?.name || ''}`.toLowerCase()
  if (text.includes('super')) return { key: 'superadmin', ...PORTAL_META.superadmin }
  if (text.includes('teacher') || text.includes('faculty'))
    return { key: 'teacher', ...PORTAL_META.teacher }
  if (text.includes('leader')) return { key: 'leader', ...PORTAL_META.leader }
  if (text.includes('transport')) return { key: 'transport', ...PORTAL_META.transport }
  if (text.includes('disciplin')) return { key: 'disciplinary', ...PORTAL_META.disciplinary }
  if (text.includes('gate')) return { key: 'gate', ...PORTAL_META.gate }
  if (text.includes('admin')) return { key: 'admin', ...PORTAL_META.admin }
  return { key: 'portal', portal: 'Daily Check', code: 'PORTAL' }
}

const readSidebarHidden = () => {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

const todayLabel = () =>
  new Date().toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })

function NavIcon({ id = '', label = '' }) {
  const key = `${id} ${label}`.toLowerCase()

  if (key.includes('inbox') || key.includes('message') || key.includes('chat')) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    )
  }
  if (key.includes('bus') || key.includes('route') || key.includes('transport')) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="4" y="4" width="16" height="14" rx="3" />
        <path d="M4 11h16M8 18v2M16 18v2M8 15h.01M16 15h.01" />
      </svg>
    )
  }
  if (key.includes('student') || key.includes('roster') || key.includes('section')) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    )
  }
  if (key.includes('approval') || key.includes('review') || key.includes('check') || key.includes('attend')) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 11l3 3L22 4" />
        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
      </svg>
    )
  }
  if (key.includes('data') || key.includes('sheet') || key.includes('entry') || key.includes('register')) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M3 9h18M9 21V9" />
      </svg>
    )
  }
  if (key.includes('track') || key.includes('trend') || key.includes('report')) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 3v18h18" />
        <path d="m19 9-5 5-4-4-3 3" />
      </svg>
    )
  }
  if (key.includes('exit') || key.includes('pass') || key.includes('gate') || key.includes('watch')) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </svg>
    )
  }
  if (key.includes('nc') || key.includes('extra') || key.includes('disciplin')) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <path d="M14 2v6h6M8 13h8M8 17h6" />
      </svg>
    )
  }

  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  )
}

function SignOutIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function PanelIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M9 3v18" />
    </svg>
  )
}

export default function Shell({
  user,
  nav = [],
  activeNav,
  crumb,
  title,
  subtitle,
  actions,
  onSignOut,
  children,
}) {
  const initials = initialsFor(user?.name)
  const mobileNav = useRef(null)
  const [sidebarHidden, setSidebarHidden] = useState(readSidebarHidden)
  const meta = resolvePortalMeta({ nav, crumb, user })

  const toggleSidebar = () => {
    setSidebarHidden((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0')
      } catch {
        // Ignore storage errors.
      }
      return next
    })
  }

  // On a phone the section links scroll sideways, so keep the current page in
  // view when the route changes instead of leaving the strip where it was.
  useEffect(() => {
    const active = mobileNav.current?.querySelector('.nav-item.is-active')
    if (active) active.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [activeNav])

  const navLink = (item, detailed = true) => {
    const active = activeNav === item.id
    const sub = NAV_SUBTITLES[item.id]
    return (
      <a
        key={item.id}
        className={`nav-item${active ? ' is-active' : ''}`}
        href={item.href || `#${item.id}`}
        aria-current={active ? 'page' : undefined}
      >
        {detailed ? (
          <span className="nav-item-icon">
            <NavIcon id={item.id} label={item.label} />
          </span>
        ) : null}
        <span className="nav-item-text">
          <span className="nav-item-title">{item.label}</span>
          {detailed && sub ? <span className="nav-item-sub">{sub}</span> : null}
        </span>
        {item.chip ? <span className="nav-chip">{item.chip}</span> : null}
        {detailed && active && !item.chip ? <span className="nav-active-dot" aria-hidden="true" /> : null}
      </a>
    )
  }

  return (
    <div className={`shell${sidebarHidden ? ' is-sidebar-hidden' : ''}`}>
      <aside className="sidebar" aria-hidden={sidebarHidden || undefined}>
        <div className="sidebar-brand">
          <img
            src="/transcend-logo.png"
            alt="Transcend Group of Institutions"
            className="sidebar-logo"
          />
        </div>

        <div className="user">
          <span className="user-avatar">{initials}</span>
          <span className="user-text">
            <span className="user-name">{user?.name}</span>
            <span className={`user-badge${meta.key === 'superadmin' ? ' is-super' : ''}`}>
              {meta.portal}
            </span>
          </span>
        </div>

        <div className="sidebar-body">
          <div className="sidebar-section-label">Daily Check Modules</div>
          <nav className="nav" aria-label="Dashboard sections">
            {nav.map((item) => navLink(item, true))}
          </nav>
        </div>

        <div className="sidebar-footer">
          <div className="sidebar-status">
            <span className="status-dot" aria-hidden="true" />
            <span>Campus Live</span>
            <span className="sidebar-date">{todayLabel()}</span>
          </div>

          <button type="button" className="logout" onClick={onSignOut}>
            <SignOutIcon />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="shell-main">
        {/* Desktop Floating Glass Workspace Header (Overall360 Pattern) */}
        <header className="workspace-header">
          <div className="workspace-header-left">
            <button
              type="button"
              className="sidebar-toggle"
              onClick={toggleSidebar}
              aria-label={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
              title={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
            >
              <PanelIcon />
            </button>

            <div className="workspace-titles">
              <div className="workspace-tag-row">
                <span className="workspace-badge">{meta.code}</span>
                {crumb ? (
                  <>
                    <span className="workspace-sep" aria-hidden="true">
                      /
                    </span>
                    <span className="workspace-crumb">{crumb}</span>
                  </>
                ) : null}
              </div>
              <h1 className="workspace-heading">{title}</h1>
            </div>
          </div>

          <div className="workspace-header-right">
            {subtitle ? <div className="workspace-sub">{subtitle}</div> : null}
            <div className="workspace-user-pill">
              <span className="status-dot" aria-hidden="true" />
              <span>{user?.name}</span>
            </div>
          </div>
        </header>

        {/* Mobile Sticky Glass Top Bar + Scrollable Nav */}
        <div className="shell-top">
          <img
            src="/transcend-logo.png"
            alt="Transcend Group of Institutions"
            className="mobile-logo"
          />
          <button type="button" className="shell-top-logout" onClick={onSignOut}>
            Sign out
          </button>
        </div>

        {nav.length ? (
          <nav className="shell-nav" aria-label="Dashboard sections" ref={mobileNav}>
            {nav.map((item) => navLink(item, false))}
          </nav>
        ) : null}

        <main className="main">
          <header className="page-head mobile-page-head">
            {crumb ? <p className="crumb">{crumb}</p> : null}
            <h1 className="page-title">{title}</h1>
            {subtitle ? <p className="page-sub">{subtitle}</p> : null}
          </header>

          {actions ? <div className="page-actions">{actions}</div> : null}

          {children}
        </main>
      </div>
    </div>
  )
}
