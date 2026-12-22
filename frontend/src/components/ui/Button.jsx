// Tombol dasar yang dipakai di seluruh website. Halaman cukup memanggil <Button>, tanpa menulis gaya tombol sendiri.
//
// Contoh:
//   <Button onClick={...}>Hubungkan wallet</Button>
//   <Button variant="secondary" size="sm">Batal</Button>
//   <Button loading>Memproses</Button>
//   <Button as="a" href="https://metamask.io">Pasang MetaMask</Button>

const VARIANTS = {
  primary: 'bg-action text-action-ink hover:bg-inv-surface',
  secondary: 'bg-page text-ink border border-line-strong hover:bg-surface',
  ghost: 'bg-transparent text-ink-2 hover:bg-surface hover:text-ink',
}

const SIZES = {
  sm: 'h-8 px-3 text-sm',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-5 text-base',
}

export default function Button({
  as: Tag = 'button',
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  className = '',
  children,
  ...props
}) {
  const isDisabled = disabled || loading
  return (
    <Tag
      {...(Tag === 'button' && { type: props.type ?? 'button', disabled: isDisabled })}
      aria-busy={loading || undefined}
      aria-disabled={isDisabled || undefined}
      className={[
        'inline-flex items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap',
        'transition-[background-color,border-color,color,transform] duration-150 ease-out',
        'active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action',
        'disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
        VARIANTS[variant],
        SIZES[size],
        className,
      ].join(' ')}
      {...props}
    >
      {loading && (
        <span aria-hidden="true" className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" />
      )}
      {children}
    </Tag>
  )
}
