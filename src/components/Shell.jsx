import { useEffect, useRef, useState } from 'react'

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
  superadmin: { portal: 'Super Admin', tagline: 'Approve · Oversee' },
  admin: { portal: 'Admin Portal', tagline: 'Manage · Coordinate' },
  teacher: { portal: 'Faculty Portal', tagline: 'Verify · Guide' },
  leader: { portal: 'Class Leader', tagline: 'Track · Connect' },
  transport: { portal: 'Transport Desk', tagline: 'Routes · Arrivals' },
  gate: { portal: 'Gate Security', tagline: 'Verify · Protect' },
  disciplinary: { portal: 'Discipline Desk', tagline: 'Review · Record' },
}

function BrandGlyph() {
  return (
    <span className="brand-glyph" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
        <path
          d="M5.5 12.5 10 17l8.5-9.5"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}

function NavIcon({ id = '', label = '' }) {
  const key = `${id} ${label}`.toLowerCase()

  if (key.includes('inbox') || key.includes('message') || key.includes('chat')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    )
  }
  if (key.includes('bus') || key.includes('route') || key.includes('transport')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="4" y="4" width="16" height="14" rx="3" />
        <path d="M4 11h16M8 18v2M16 18v2M8 15h.01M16 15h.01" />
      </svg>
    )
  }
  if (key.includes('student') || key.includes('roster') || key.includes('section')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    )
  }
  if (key.includes('approval') || key.includes('review') || key.includes('check') || key.includes('attend')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 11l3 3L22 4" />
        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
      </svg>
    )
  }
  if (key.includes('data') || key.includes('sheet') || key.includes('entry') || key.includes('register')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M3 9h18M9 21V9" />
      </svg>
    )
  }
  if (key.includes('track') || key.includes('trend') || key.includes('report')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 3v18h18" />
        <path d="m19 9-5 5-4-4-3 3" />
      </svg>
    )
  }
  if (key.includes('exit') || key.includes('pass') || key.includes('gate') || key.includes('watch')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </svg>
    )
  }
  if (key.includes('nc') || key.includes('extra') || key.includes('disciplin')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <path d="M14 2v6h6M8 13h8M8 17h6" />
      </svg>
    )
  }

  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function SidebarToggleIcon({ hidden }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {hidden ? <path d="m9 18 6-6-6-6" /> : <path d="m15 18-6-6 6-6" />}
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
  const [sidebarHidden, setSidebarHidden] = useState(false)
  const meta = PORTAL_META[user?.role] || { portal: 'Daily Check', tagline: 'Campus Portal' }

  // On a phone the section links scroll sideways, so keep the current page in
  // view when the route changes instead of leaving the strip where it was.
  useEffect(() => {
    const active = mobileNav.current?.querySelector('.nav-item.is-active')
    if (active) active.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [activeNav])

  const navLink = (item, withIcon = true) => (
    <a
      key={item.id}
      className={`nav-item${activeNav === item.id ? ' is-active' : ''}`}
      href={item.href || `#${item.id}`}
      aria-current={activeNav === item.id ? 'page' : undefined}
    >
      {withIcon ? (
        <span className="nav-item-icon">
          <NavIcon id={item.id} label={item.label} />
        </span>
      ) : null}
      <span className="nav-item-text">{item.label}</span>
      {item.chip ? <span className="nav-chip">{item.chip}</span> : null}
    </a>
  )

  return (
    <>
      <div className="ambient-canvas" aria-hidden="true">
        <div className="ambient-orb ambient-orb-1" />
        <div className="ambient-orb ambient-orb-2" />
        <div className="ambient-orb ambient-orb-3" />
      </div>

      <div className={`shell${sidebarHidden ? ' is-sidebar-hidden' : ''}`}>
        <aside className="sidebar" aria-hidden={sidebarHidden || undefined}>
          <div className="sidebar-brand">
            <div className="brand-mark">
              <BrandGlyph />
              <span>Daily Check</span>
            </div>
            <div className="sidebar-brand-text">
              <div className="sidebar-brand-title">{meta.portal}</div>
              <div className="sidebar-brand-sub">{meta.tagline}</div>
            </div>
          </div>

          <div className="sidebar-body">
            <div className="sidebar-section-label">Main Menu</div>
            <nav className="nav" aria-label="Dashboard sections">
              {nav.map((item) => navLink(item, true))}
            </nav>
          </div>

          <div className="sidebar-footer">
            <div className="user">
              <span className="user-avatar">{initials}</span>
              <span className="user-text">
                <span className="user-name">{user?.name}</span>
                <span className="user-role">{user?.role}</span>
              </span>
            </div>

            <button type="button" className="logout" onClick={onSignOut}>
              <SignOutIcon />
              <span>Log out</span>
            </button>
          </div>
        </aside>

        <button
          type="button"
          className="sidebar-toggle"
          onClick={() => setSidebarHidden((prev) => !prev)}
          aria-label={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
          title={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
        >
          <SidebarToggleIcon hidden={sidebarHidden} />
        </button>

        <div className="shell-main">
          <div className="shell-top">
            <span className="brand-mark">
              <BrandGlyph />
              <span>Daily Check</span>
            </span>
            <button type="button" className="shell-top-logout" onClick={onSignOut}>
              Log out
            </button>
          </div>

          {nav.length ? (
            <nav className="shell-nav" aria-label="Dashboard sections" ref={mobileNav}>
              {nav.map((item) => navLink(item, false))}
            </nav>
          ) : null}

          <main className="main">
            <header className="page-head">
              {crumb ? <p className="crumb">{crumb}</p> : null}
              <h1 className="page-title">{title}</h1>
              {subtitle ? <p className="page-sub">{subtitle}</p> : null}
            </header>

            {actions ? <div className="page-actions">{actions}</div> : null}

            {children}
          </main>
        </div>
      </div>
    </>
  )
}
