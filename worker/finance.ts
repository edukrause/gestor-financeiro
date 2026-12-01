import { HttpError, json, readBody } from './http'

const transactionFields = 'id, kind, description, category, date, amount_cents / 100.0 AS amount, fixed, favorite'
const goalFields = 'id, name, deadline, saved_cents / 100.0 AS saved, target_cents / 100.0 AS target'
type TransactionRow = Record<string, unknown> & { fixed: number; favorite: number }

function transaction(row: TransactionRow) {
  return { ...row, fixed: Boolean(row.fixed), favorite: Boolean(row.favorite) }
}

function textField(value: unknown, label: string, max: number) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new HttpError(400, `Informe ${label} com até ${max} caracteres.`)
  }
  return value.trim()
}

function dateField(value: unknown) {
  if (typeof value !== 'string' || !/^(19\d{2}|[2-9]\d{3})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value)
    || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, 'Informe uma data válida.')
  }
  return value
}

function centsField(value: unknown, min: number) {
  const cents = typeof value === 'number' ? Math.round(value * 100) : NaN
  if (!Number.isSafeInteger(cents) || cents < min || cents > 99_999_999_999 || value !== cents / 100) {
    throw new HttpError(400, 'Informe um valor válido em reais, com até duas casas decimais.')
  }
  return cents
}

export async function finance(request: Request, url: URL, db: D1Database, userId: string) {
  if (request.method === 'GET' && url.pathname === '/api/finance') {
    const [transactions, goals] = await db.batch([
      db.prepare(`SELECT ${transactionFields} FROM transactions WHERE user_id = ? ORDER BY date DESC, id DESC`).bind(userId),
      db.prepare(`SELECT ${goalFields} FROM goals WHERE user_id = ? ORDER BY deadline, id`).bind(userId),
    ])
    return json({ transactions: (transactions.results as TransactionRow[]).map(transaction), goals: goals.results })
  }

  const match = /^\/api\/(transactions|goals)(?:\/([1-9]\d*))?(\/favorite)?$/.exec(url.pathname)
  if (!match) throw new HttpError(404, 'Rota inexistente.')
  const [, table, itemId, favoriteRoute] = match
  const id = itemId ? Number(itemId) : null
  if (id !== null && !Number.isSafeInteger(id)) throw new HttpError(404, 'Registro não encontrado.')
  const isTransaction = table === 'transactions'
  const fields = isTransaction ? transactionFields : goalFields
  if (favoriteRoute) {
    if (!isTransaction || id === null || request.method !== 'PATCH') throw new HttpError(404, 'Rota inexistente.')
    const { favorite } = await readBody(request)
    if (typeof favorite !== 'boolean') throw new HttpError(400, 'Informe se deseja favoritar a transação.')
    const row = await db.prepare(`UPDATE transactions SET favorite = ? WHERE id = ? AND user_id = ? RETURNING ${transactionFields}`)
      .bind(Number(favorite), id, userId).first<TransactionRow>()
    if (!row) throw new HttpError(404, 'Registro não encontrado.')
    return json(transaction(row))
  }
  if (request.method === 'DELETE' && id !== null) {
    const result = await db.prepare(`DELETE FROM ${table} WHERE id = ? AND user_id = ?`).bind(id, userId).run()
    if (!result.meta.changes) throw new HttpError(404, 'Registro não encontrado.')
    return json({ deleted: true })
  }
  if (!(request.method === 'POST' && id === null) && !(request.method === 'PUT' && id !== null)) {
    throw new HttpError(404, 'Rota inexistente.')
  }

  const body = await readBody(request)
  let columns: string
  let values: (string | number)[]
  if (isTransaction) {
    if (body.kind !== 'income' && body.kind !== 'expense') throw new HttpError(400, 'Selecione entrada ou saída.')
    if (typeof body.fixed !== 'boolean') throw new HttpError(400, 'Informe se a despesa é fixa.')
    columns = 'kind,description,category,date,amount_cents,fixed'
    values = [
      body.kind, textField(body.description, 'uma descrição', 120), textField(body.category, 'uma categoria', 64),
      dateField(body.date), centsField(body.amount, 1), Number(body.kind === 'expense' && body.fixed),
    ]
  } else {
    columns = 'name,deadline,saved_cents,target_cents'
    values = [
      textField(body.name, 'um nome', 100), dateField(body.deadline), centsField(body.saved, 0), centsField(body.target, 1),
    ]
  }
  const row = id === null
    ? await db.prepare(`INSERT INTO ${table} (user_id,${columns}) VALUES (?,${values.map(() => '?').join(',')}) RETURNING ${fields}`)
      .bind(userId, ...values).first<TransactionRow>()
    : await db.prepare(`UPDATE ${table} SET ${columns.split(',').map(column => `${column} = ?`).join(',')} WHERE id = ? AND user_id = ? RETURNING ${fields}`)
      .bind(...values, id, userId).first<TransactionRow>()
  if (!row) throw new HttpError(404, 'Registro não encontrado.')
  return json(isTransaction ? transaction(row) : row, id === null ? 201 : 200)
}
