// Label status kecil dengan titik warna. Contoh: <Badge tone="positive">Terbuka</Badge>
const DOTS = {
  positive: 'bg-positive',
  accent: 'bg-accent',
  muted: 'bg-line-strong',
}

export default function Badge({ tone = 'muted', children }) {
  return (
    <span className="inline-flex h-6 items-center gap-2 rounded-md border border-line bg-page px-2 text-xs whitespace-nowrap">
      <span aria-hidden="true" className={`size-1.5 rounded-full ${DOTS[tone]}`} />
      {children}
    </span>
  )
}
