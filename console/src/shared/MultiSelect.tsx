import { useEffect, useRef } from 'react'

export interface Option {
  value: string
  label: string
}

/** A dropdown of checkboxes. An empty selection means "any". */
export function MultiSelect({
  label,
  options,
  selected,
  onChange,
}: {
  label: string
  options: Option[]
  selected: string[]
  onChange: (values: string[]) => void
}) {
  const details = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    function close(event: MouseEvent) {
      if (details.current && !details.current.contains(event.target as Node)) details.current.open = false
    }
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [])

  const summary =
    selected.length === 0
      ? `All ${label.toLowerCase()}`
      : selected.length === 1
        ? (options.find((o) => o.value === selected[0])?.label ?? selected[0])
        : `${selected.length} ${label.toLowerCase()}`

  function toggle(value: string) {
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value])
  }

  return (
    <details className={selected.length ? 'multi active' : 'multi'} ref={details}>
      <summary aria-label={label}>{summary}</summary>
      <div className="multi-menu">
        {options.length === 0 && <div className="muted small">Nothing to choose yet.</div>}
        {options.map((option) => (
          <label key={option.value}>
            <input type="checkbox" checked={selected.includes(option.value)} onChange={() => toggle(option.value)} />
            {option.label}
          </label>
        ))}
        {selected.length > 0 && (
          <button type="button" className="link-button" onClick={() => onChange([])}>
            Clear
          </button>
        )}
      </div>
    </details>
  )
}
