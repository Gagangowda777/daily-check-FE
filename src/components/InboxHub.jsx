import { useState } from 'react'
import AnnouncementBoard from './AnnouncementBoard.jsx'
import AdminLeaderMessages from './AdminLeaderMessages.jsx'
import ChatInbox from './ChatInbox.jsx'
import AdminTracking from '../pages/admin/AdminTracking.jsx'
import './inboxhub.css'

const TABS = [
  { id: 'chats', label: 'Chats' },
  { id: 'announcement', label: 'Announcement' },
  { id: 'broadcast', label: 'Broadcast' },
]

const ADMIN_TABS = [
  { id: 'broadcast', label: 'Broadcast' },
  { id: 'update', label: 'Update' },
  { id: 'authorized-exit', label: 'Authorized exit' },
  ...TABS.slice(0, 2),
]

const SUPERADMIN_TABS = [
  ...TABS,
  { id: 'update', label: 'Update' },
  { id: 'authorized-exit', label: 'Authorized exit' },
]

const LEADER_TABS = [
  ...TABS,
  { id: 'update', label: 'Update' },
  { id: 'authorized-exit', label: 'Authorized exit' },
]

export default function InboxHub({
  children,
  selectedSections = [],
  leaderInbox = false,
  leaderEmail = '',
  showAdminMessages = false,
  messageTabsLast = false,
  canPostAnnouncement = false,
  canPostBroadcast = false,
  readTracking = false,
  showBroadcast = true,
  showAnnouncement = true,
  announcementUploader = null,
  broadcastUploader = null,
}) {
  const [tab, setTab] = useState(messageTabsLast ? 'chats' : showAdminMessages ? 'broadcast' : 'chats')
  const tabOrder = leaderInbox
    ? LEADER_TABS
    : messageTabsLast
      ? SUPERADMIN_TABS
      : showAdminMessages
        ? ADMIN_TABS
        : TABS
  const tabs = tabOrder.filter(
    (item) =>
      (showBroadcast || item.id !== 'broadcast') &&
      (showAnnouncement || item.id !== 'announcement')
  )

  return (
    <div className="ih-wrap">
      <div className="ih-tabs" role="tablist" aria-label="Inbox sections">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`ih-tab${tab === item.id ? ' is-active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* The chat pane stays mounted so a half-written message survives a look
          at the boards. */}
      <div className="ih-pane" hidden={tab !== 'chats'}>
        {children}
      </div>

      {leaderInbox && (tab === 'update' || tab === 'authorized-exit') ? (
        <ChatInbox
          role="leader"
          leaderEmail={leaderEmail}
          leaderMessageType={tab}
          readOnlyInbox
        />
      ) : null}

      {tab === 'broadcast' ? (
        readTracking ? (
          <AdminTracking
            fixedKind="broadcast"
            showTypeTabs={false}
            selectedSections={selectedSections}
            broadcastUploader={broadcastUploader}
            canPostBroadcast={canPostBroadcast}
          />
        ) : (
          <AnnouncementBoard kind="broadcast" readOnly />
        )
      ) : showAdminMessages && (tab === 'update' || tab === 'authorized-exit') ? (
        <AdminLeaderMessages kind={tab} selectedSections={selectedSections} />
      ) : readTracking && showAnnouncement && tab === 'announcement' ? (
        <AdminTracking
          fixedKind="announcement"
          showTypeTabs={false}
          selectedSections={selectedSections}
          announcementUploader={announcementUploader}
          canPostAnnouncement={canPostAnnouncement}
        />
      ) : tab === 'announcement' ? (
        <AnnouncementBoard readOnly={!canPostAnnouncement} />
      ) : null}
    </div>
  )
}
