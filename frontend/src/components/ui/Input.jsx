// Kolom isian lengkap: label, input, satuan, dan teks bantuan.
// Jika ada error, pesannya menggantikan teks bantuan.
//
// Contoh: <Input label="Iuran" unit="CMU" hint="..." error={errors.iuran} value={v} onChange={...} />
import { useId } from 'react'

export default function Input({ label, unit, hint, error, className = '', ...props }) {
  const id = useId()
  const note = error || hint
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div
        className={[
          'mt-2 flex h-11 items-center gap-2 rounded-md border bg-page px-3',
          'transition-colors duration-150 ease-out',
          'focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-action',
          'has-disabled:opacity-60',
          error ? 'border-negative' : 'border-line-strong',
        ].join(' ')}
      >
        <input
          id={id}
          type="text"
          autoComplete="off"
          aria-invalid={Boolean(error)}
          aria-describedby={note ? `${id}-note` : undefined}
          className="min-w-0 flex-1 bg-transparent tabular-nums outline-none"
          {...props}
        />
        {unit && <span className="text-sm text-ink-2">{unit}</span>}
      </div>
      {note && (
        <p id={`${id}-note`} className={`mt-2 text-sm ${error ? 'text-negative' : 'text-ink-2'}`}>
          {note}
        </p>
      )}
    </div>
  )
}
