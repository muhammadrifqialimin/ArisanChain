// Pilihan dropdown dengan label. Contoh:
//   <Select label="Grup" value={v} onChange={...}><option value="">Semua grup</option></Select>
import { useId } from 'react'

export default function Select({ label, className = '', children, ...props }) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        className="mt-2 h-10 w-full cursor-pointer rounded-md border border-line-strong bg-page px-3 text-sm transition-colors duration-150 ease-out hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        {...props}
      >
        {children}
      </select>
    </div>
  )
}
