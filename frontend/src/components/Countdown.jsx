// Hitung mundur ke tenggat fase. deadline dan now = timestamp dalam detik, seperti phaseDeadline di contract.

const pad = (n) => String(n).padStart(2, '0')

/** 105 -> "01:45", 3700 -> "01:01:40", 90000 -> "1 hari 01:00:00" */
function formatLeft(seconds) {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const clock = `${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`
  if (days > 0) return `${days} hari ${pad(hours)}:${clock}`
  return hours > 0 ? `${pad(hours)}:${clock}` : clock
}

export default function Countdown({ deadline, now }) {
  // Contract baru mengizinkan fase dimajukan setelah tenggat benar-benar lewat (waktu blok > deadline)
  if (now > deadline) return <span className="text-sm">Tenggat sudah lewat</span>
  return (
    <span role="timer" className="text-sm text-ink-2">
      Sisa waktu <span className="ml-1 font-mono text-base text-ink tabular-nums">{formatLeft(deadline - now)}</span>
    </span>
  )
}
