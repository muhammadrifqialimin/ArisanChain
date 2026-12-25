// Label status grup: Terbuka, ronde dan fase yang sedang berjalan (Setor / Commit / Reveal), atau Selesai.
import Badge from './ui/Badge'
import { GROUP_STATUS, PHASE_NAMES } from '../hooks/useGroups'

export default function PhaseBadge({ group }) {
  if (group.status === GROUP_STATUS.OPEN) return <Badge tone="positive">Terbuka</Badge>
  if (group.status === GROUP_STATUS.FINISHED) return <Badge>Selesai</Badge>
  return (
    <Badge tone="accent">
      Ronde {group.currentRound} dari {group.maxMembers} · {PHASE_NAMES[group.phase]}
    </Badge>
  )
}
