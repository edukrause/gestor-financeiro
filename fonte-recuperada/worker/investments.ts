import { centsField, dateField, HttpError, json, readBody } from './http'
import { transaction, transactionFields, type TransactionRow } from './transactions'

export const investmentFields = 'id, name, invested_cents / 100.0 AS invested, current_cents / 100.0 AS current'

export function investmentContributionsQuery(db: D1Database, userId: string, investmentId?: number) {
  return db.prepare(`SELECT c.id, c.investment_id AS investmentId, c.date, c.amount_cents / 100.0 AS amount
    FROM investment_contributions c JOIN investments i ON i.id = c.investment_id
    WHERE i.user_id = ? ${investmentId === undefined ? '' : 'AND i.id = ?'}
    ORDER BY c.date DESC, c.id DESC`).bind(userId, ...(investmentId === undefined ? [] : [investmentId]))
}

export async function addInvestmentContribution(request: Request, db: D1Database, userId: string, id: number) {
  if (!Number.isSafeInteger(id)) throw new HttpError(404, 'Investimento não encontrado.')
  const body = await readBody(request)
  const { requestKey } = body
  if (typeof requestKey !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestKey)) {
    throw new HttpError(400, 'Identificador de aporte inválido.')
  }
  const amount = centsField(body.amount, 1)
  const date = dateField(body.date)
  const [added, investments, contributions, recorded, movements] = await db.batch<Record<string, unknown>>([
    db.prepare(`INSERT INTO investment_contributions (investment_id, request_key, amount_cents, date)
      SELECT id, ?, ?, ? FROM investments WHERE id = ? AND user_id = ?
      AND invested_cents <= 99999999999 - ? AND current_cents <= 99999999999 - ?
      ON CONFLICT (investment_id, request_key) DO NOTHING`)
      .bind(requestKey, amount, date, id, userId, amount, amount),
    db.prepare(`SELECT ${investmentFields} FROM investments WHERE id = ? AND user_id = ?`).bind(id, userId),
    investmentContributionsQuery(db, userId, id),
    db.prepare(`SELECT c.amount_cents, c.date FROM investment_contributions c
      JOIN investments i ON i.id = c.investment_id WHERE i.id = ? AND i.user_id = ? AND c.request_key = ?`)
      .bind(id, userId, requestKey),
    db.prepare(`SELECT ${transactionFields} FROM transactions WHERE user_id = ? AND investment_contribution_id = (
      SELECT id FROM investment_contributions WHERE investment_id = ? AND request_key = ?
    )`).bind(userId, id, requestKey),
  ])
  const investment = investments.results[0]
  if (!investment) throw new HttpError(404, 'Investimento não encontrado.')
  const entry = recorded.results[0]
  if (!entry) throw new HttpError(400, 'O aporte ultrapassa o valor máximo deste investimento.')
  if (entry.amount_cents !== amount || entry.date !== date) throw new HttpError(409, 'Este aporte já foi registrado.')
  const movement = movements.results[0] as TransactionRow | undefined
  return json({
    investment, contributions: contributions.results, transaction: movement ? transaction(movement) : null,
  }, added.meta.changes ? 201 : 200)
}
