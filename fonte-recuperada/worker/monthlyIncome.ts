import { monthlyIncomeDescriptions } from '../src/data/monthlyIncome'
import type { MonthlyIncomeSetting } from '../src/data/types'

const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })

export function incomeDate(timestamp = Date.now()) {
  const parts = Object.fromEntries(localDate.formatToParts(new Date(timestamp)).map(part => [part.type, part.value]))
  const year = Number(parts.year)
  const month = Number(parts.month)
  const day = Number(parts.day)
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const nextMonth = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7)
  return { month: `${parts.year}-${parts.month}`, day, lastDay, nextMonth }
}

export function incomeSettings(db: D1Database, userId: string) {
  return db.prepare('SELECT source, amount_cents / 100.0 AS amount, automatic, day FROM monthly_income_settings WHERE user_id = ?').bind(userId)
}

export function formatIncomeSettings(rows: Record<string, unknown>[]) {
  return rows.map(setting => ({ ...setting, automatic: Boolean(setting.automatic) }))
}

export function storeIncomeSettings(db: D1Database, userId: string, setting: MonthlyIncomeSetting, cents: number, date: ReturnType<typeof incomeDate>) {
  const startMonth = date.day > Math.min(setting.day, date.lastDay) ? date.nextMonth : date.month
  return db.prepare(`INSERT INTO monthly_income_settings (user_id, source, amount_cents, automatic, day, start_month)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, source) DO UPDATE SET amount_cents = excluded.amount_cents,
      automatic = excluded.automatic, day = excluded.day, start_month = excluded.start_month`)
    .bind(userId, setting.source, cents, Number(setting.automatic), setting.day, startMonth)
}

export function postMonthlyIncome(db: D1Database, date: ReturnType<typeof incomeDate>, userId?: string) {
  return db.prepare(`WITH eligible AS (
    SELECT user_id, source, amount_cents, min(day, ?) AS due_day,
      CASE source WHEN 'cash' THEN ? ELSE ? END AS description
    FROM monthly_income_settings
    WHERE automatic = 1 AND start_month <= ? ${userId ? 'AND user_id = ?' : ''}
  )
  INSERT INTO monthly_income_credits (user_id, source, month, amount_cents, description, credit_date)
  SELECT eligible.user_id, eligible.source, ?, eligible.amount_cents, eligible.description,
    ? || '-' || printf('%02d', eligible.due_day)
  FROM eligible
  WHERE eligible.due_day <= ? AND NOT EXISTS (
    SELECT 1 FROM transactions
    WHERE user_id = eligible.user_id AND source = eligible.source AND kind = 'income'
      AND description = eligible.description COLLATE NOCASE AND date BETWEEN ? AND ?
  )
  ON CONFLICT (user_id, source, month) DO NOTHING`)
    .bind(date.lastDay, monthlyIncomeDescriptions.cash, monthlyIncomeDescriptions.meal_allowance,
      date.month, ...(userId ? [userId] : []), date.month, date.month, date.day,
      `${date.month}-01`, `${date.month}-31`)
}
