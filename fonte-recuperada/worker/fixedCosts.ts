import { categoryPathLimit } from '../src/data/categories'
import { fixedCostNameLimit, maxInstallments } from '../src/data/fixedCosts'
import type { Transaction } from '../src/data/types'
import { centsField, dateField, HttpError, optionalTextField, readBody, textField, walletField } from './http'
import { incomeDate } from './monthlyIncome'

const postedCount = '(SELECT COUNT(*) FROM fixed_cost_entries WHERE fixed_cost_id = f.id)'

export function fixedCostsQuery(db: D1Database, userId: string) {
  return db.prepare(`SELECT f.id, f.description, f.category, f.source, f.amount_cents / 100.0 AS amount,
    f.automatic, f.day, f.installments, f.previously_paid AS previouslyPaid,
    (SELECT group_concat(month) FROM fixed_cost_entries WHERE fixed_cost_id = f.id) AS posted_months
    FROM fixed_costs f WHERE f.user_id = ? ORDER BY f.description COLLATE NOCASE, f.id`).bind(userId)
}

export function formatFixedCosts(rows: Record<string, unknown>[]) {
  return rows.map(({ posted_months, ...cost }) => ({
    ...cost, automatic: Boolean(cost.automatic), months: typeof posted_months === 'string' ? posted_months.split(',') : [],
  }))
}

function recordFixedCosts(db: D1Database, where: string, conditions: (number | string)[], month: string,
  dateSql: string, dates: (number | string)[], override: { source?: Transaction['source']; amountCents?: number } = {}) {
  return db.prepare(`WITH ready AS (
    SELECT f.*, ${postedCount} AS posted FROM fixed_costs f WHERE ${where}
  )
  INSERT INTO fixed_cost_entries (fixed_cost_id, month, user_id, description, category, amount_cents, payment_date, source)
  SELECT id, ?, user_id, description || CASE WHEN installments IS NULL THEN ''
    ELSE ' · Parcela ' || (previously_paid + posted + 1) || '/' || installments END,
    category, COALESCE(?, amount_cents), ${dateSql}, COALESCE(?, source)
  FROM ready
  WHERE installments IS NULL OR previously_paid + posted < installments
  ON CONFLICT (fixed_cost_id, month) DO NOTHING`).bind(...conditions, month, override.amountCents ?? null, ...dates, override.source ?? null)
}

export function postFixedCosts(db: D1Database, date: ReturnType<typeof incomeDate>, userId?: string) {
  return recordFixedCosts(db,
    `f.automatic = 1 AND f.start_month <= ? AND min(f.day, ?) <= ? ${userId ? 'AND f.user_id = ?' : ''}`,
    [date.month, date.lastDay, date.day, ...(userId ? [userId] : [])],
    date.month, "? || '-' || printf('%02d', min(day, ?))", [date.month, date.lastDay],
  )
}

export async function changeFixedCost(
  request: Request, db: D1Database, userId: string, transactionQuery: D1PreparedStatement,
) {
  const path = new URL(request.url).pathname
  const match = /^\/api\/fixed-costs(?:\/([1-9]\d*))?(\/entries)?$/.exec(path)
  if (!match) throw new HttpError(404, 'Rota inexistente.')
  const id = match[1] ? Number(match[1]) : null
  if (id !== null && !Number.isSafeInteger(id)) throw new HttpError(404, 'Gasto fixo não encontrado.')
  const method = request.method
  const date = incomeDate()
  let change: D1PreparedStatement
  if (match[2] && id !== null && method === 'POST') {
    const body = await readBody(request)
    const paymentDate = dateField(body.date)
    const source = body.source === undefined ? undefined : walletField(body.source)
    const amountCents = body.amount === undefined ? undefined : centsField(body.amount, 1)
    change = recordFixedCosts(db, 'f.id = ? AND f.user_id = ?', [id, userId], paymentDate.slice(0, 7), '?', [paymentDate], { source, amountCents })
  } else if (!match[2] && id !== null && method === 'DELETE') {
    change = db.prepare('DELETE FROM fixed_costs WHERE id = ? AND user_id = ?').bind(id, userId)
  } else if (!match[2] && ((method === 'POST' && id === null) || (method === 'PUT' && id !== null))) {
    const body = await readBody(request)
    const description = textField(body.description, 'a descrição', fixedCostNameLimit)
    const category = optionalTextField(body.category, 'uma categoria', categoryPathLimit)
    const wallet = body.source === undefined ? null : walletField(body.source)
    const cents = centsField(body.amount, 1)
    const { automatic, day, installments, previouslyPaid } = body
    if (typeof automatic !== 'boolean') throw new HttpError(400, 'Selecione o modo de lançamento.')
    if (typeof day !== 'number' || !Number.isInteger(day) || day < 1 || day > 31) throw new HttpError(400, 'Informe um dia de 1 a 31.')
    if (installments !== null && (typeof installments !== 'number' || !Number.isInteger(installments) || installments < 2 || installments > maxInstallments)) {
      throw new HttpError(400, `Informe de 2 a ${maxInstallments} parcelas.`)
    }
    if (typeof previouslyPaid !== 'number' || !Number.isInteger(previouslyPaid) || previouslyPaid < 0 || previouslyPaid > (installments ?? 0)) {
      throw new HttpError(400, 'Revise a quantidade de parcelas já pagas.')
    }
    const startMonth = date.day > Math.min(day, date.lastDay) ? date.nextMonth : date.month
    const values = [description, category, cents, Number(automatic), day, startMonth, installments, previouslyPaid]
    change = id === null
      ? db.prepare(`INSERT INTO fixed_costs (user_id, description, category, amount_cents, automatic, day, start_month, installments, previously_paid, source)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(userId, ...values, wallet ?? 'cash')
      : db.prepare(`UPDATE fixed_costs AS f SET description = ?, category = ?, amount_cents = ?, automatic = ?, day = ?,
        start_month = ?, installments = ?, previously_paid = ?, source = COALESCE(?, source) WHERE id = ? AND user_id = ?
        AND (? IS NULL OR ? + ${postedCount} <= ?)`)
        .bind(...values, wallet, id, userId, installments, previouslyPaid, installments)
  } else {
    throw new HttpError(404, 'Rota inexistente.')
  }

  const [changed, , fixedCosts, transactions] = await db.batch<Record<string, unknown>>([
    change, postFixedCosts(db, date, userId), fixedCostsQuery(db, userId), transactionQuery,
  ])
  if (!changed.meta.changes) {
    if (!fixedCosts.results.some(cost => cost.id === id)) throw new HttpError(404, 'Gasto fixo não encontrado.')
    if (match[2]) throw new HttpError(409, 'Este gasto já foi lançado no mês ou teve todas as parcelas concluídas.')
    throw new HttpError(409, 'O total de parcelas deve incluir as que já foram pagas e lançadas.')
  }
  return { fixedCosts: formatFixedCosts(fixedCosts.results), transactions: transactions.results }
}
