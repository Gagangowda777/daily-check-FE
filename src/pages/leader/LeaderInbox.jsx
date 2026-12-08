import ChatInbox from '../../components/ChatInbox.jsx'

// The class leader's chat inbox: admin broadcasts and teacher updates in the
// conversation list, with replies to the teacher or admin.
export default function LeaderInbox({ email, onChanged }) {
  return (
    <ChatInbox
      role="leader"
      leaderEmail={email}
      hideTrackedLeaderMessages
      onSent={onChanged}
    />
  )
}
