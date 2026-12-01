import type { FinanceMonth } from '../data/finance'

export default function MonthPicker({ month, label, onChange }: {
  month: FinanceMonth
  label: string
  onChange: (month: string) => void
}) {
  function step(direction: number) {
    const date = new Date(`${month.key}-01T00:00:00Z`)
    date.setUTCMonth(date.getUTCMonth() + direction)
    onChange(date.toISOString().slice(0, 7))
  }
  return (
    <div className="month-control">
      <button className="header-button" type="button" disabled={month.key === '1900-01'}
        aria-label="Mês anterior" onClick={() => step(-1)}>‹</button>
      <label className="month-field">
        <span className="sr-only">{label}</span>
        <input type="month" min="1900-01" max="9999-12" value={month.key}
          onChange={event => {
            if (/^(19\d{2}|[2-9]\d{3})-(0[1-9]|1[0-2])$/.test(event.target.value)) onChange(event.target.value)
          }} />
      </label>
      <button className="header-button" type="button" disabled={month.key === '9999-12'}
        aria-label="Próximo mês" onClick={() => step(1)}>›</button>
    </div>
  )
}
