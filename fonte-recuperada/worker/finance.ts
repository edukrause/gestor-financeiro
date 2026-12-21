import { centsField, dateField, HttpError, json, optionalTextField, readBody, textField, walletField } from './http'
import { categoryNameLimit, categoryPathLimit } from '../src/data/categories'
import type { TransactionCategory } from '../src/data/types'
import { formatIncomeSettings, incomeDate, incomeSettings, postMonthlyIncome, storeIncomeSettings } from './monthlyIncome'
import { changeFixedCost, fixedCostsQuery, formatFixedCosts, postFixedCosts } from './fixedCosts'
import { addInvestmentContribution, investmentContributionsQuery, investmentFields } from './investments'
import { transaction, transactionFields, type TransactionRow } from './transactions'

const goalFields = 'id, name, deadline, saved_cents / 100.0 AS saved, target_cents / 100.0 AS target'
const listTransactions = `SELECT ${transactionFields} FROM transactions WHERE user_id = ? ORDER BY date DESC, id DESC`
const listCategories = 'SELECT group_name AS "group", subgroup_name AS subgroup FROM transaction_categories WHERE user_id = ?'
const catalogItem = 'user_id = ? AND group_name = ? AND subgroup_name = ?'
const transactionGroup = "trim(CASE WHEN instr(category, '›') > 0 THEN substr(category, 1, instr(category, '›') - 1) ELSE category END)"
const transactionSubgroup = "CASE WHEN instr(category, '›') > 0 THEN trim(substr(category, instr(category, '›') + 1)) ELSE '' END"
async function transactionChangeError(db: D1Database, userId: string, id: number): Promise<never> {
  const movement = await db.prepare(
    'SELECT id FROM transactions WHERE id = ? AND user_id = ? AND investment_contribution_id IS NOT NULL',
  ).bind(id, userId).first()
  if (movement) throw new HttpError(409, 'Esta movimentação foi gerada por um aporte de investimento.')
  throw new HttpError(404, 'Registro não encontrado.')
}

function categoryField(value: unknown, label: string) {
  const name = textField(value, label, categoryNameLimit)
  if (name.includes('›')) throw new HttpError(400, 'Use nomes sem o separador ›.')
  return name
}

function categoryTransactions(userId: string, { group, subgroup }: TransactionCategory) {
  return {
    where: `user_id = ? AND ${transactionGroup} = ? COLLATE NOCASE${subgroup ? ` AND (${transactionSubgroup}) = ? COLLATE NOCASE` : ''}`,
    params: subgroup ? [userId, group, subgroup] : [userId, group],
  }
}

function rememberCategory(db: D1Database, userId: string, category: TransactionCategory, source?: TransactionCategory) {
  const { where, params } = categoryTransactions(userId, category)
  return db.prepare(`INSERT INTO transaction_categories (user_id, group_name, subgroup_name)
    SELECT ?, ?, ? WHERE (EXISTS (SELECT 1 FROM transactions WHERE ${where}) OR EXISTS (SELECT 1 FROM fixed_costs WHERE ${where}))
    ${source ? `AND EXISTS (SELECT 1 FROM transaction_categories WHERE ${catalogItem})` : ''}
    ON CONFLICT DO NOTHING`)
    .bind(userId, category.group, category.subgroup, ...params, ...params, ...(source ? [userId, source.group, source.subgroup] : []))
}

async function manageCategory(request: Request, db: D1Database, userId: string) {
  const body = await readBody(request)
  const group = textField(body.group, 'o grupo', categoryPathLimit)
  const subgroup = body.subgroup === '' ? '' : textField(body.subgroup, 'o subgrupo', categoryPathLimit)
  const source = { group, subgroup }
  const { where, params } = categoryTransactions(userId, source)

  if (request.method === 'DELETE') {
    const linked = `EXISTS (SELECT 1 FROM transactions WHERE ${where}) OR EXISTS (SELECT 1 FROM fixed_costs WHERE ${where})
      OR (? = '' AND EXISTS (
        SELECT 1 FROM transaction_categories WHERE user_id = ? AND group_name = ? AND subgroup_name <> ''
      ))`
    const linkedParams = [...params, ...params, subgroup, userId, group]
    const [deleted, links, categories] = await db.batch<Record<string, unknown>>([
      db.prepare(`DELETE FROM transaction_categories WHERE ${catalogItem} AND NOT (${linked})`)
        .bind(userId, group, subgroup, ...linkedParams),
      db.prepare(`SELECT (${linked}) AS linked`).bind(...linkedParams),
      db.prepare(listCategories).bind(userId),
    ])
    if (links.results[0]?.linked) throw new HttpError(409, 'Remova os vínculos com lançamentos, gastos fixos e subgrupos antes de excluir.')
    if (!deleted.meta.changes) throw new HttpError(404, 'Categoria não encontrada.')
    return json({ categories: categories.results, transactions: [] })
  }

  const name = categoryField(body.name, 'o novo nome')
  const target = subgroup ? { group, subgroup: name } : { group: name, subgroup: '' }
  const catalogWhere = subgroup ? catalogItem : 'user_id = ? AND group_name = ?'
  const catalogParams = subgroup ? [userId, group, subgroup] : [userId, group]
  const newPath = subgroup
    ? `${transactionGroup} || ' › ' || ?`
    : `? || CASE WHEN (${transactionSubgroup}) = '' THEN '' ELSE ' › ' || (${transactionSubgroup}) END`
  try {
    const [, , renamed, transactions, fixedCosts, categories] = await db.batch([
      rememberCategory(db, userId, source),
      rememberCategory(db, userId, target, source),
      db.prepare(`UPDATE transaction_categories SET ${subgroup ? 'subgroup_name' : 'group_name'} = ? WHERE ${catalogWhere}`)
        .bind(name, ...catalogParams),
      db.prepare(`UPDATE transactions SET category = ${newPath} WHERE ${where} RETURNING id, category`).bind(name, ...params),
      db.prepare(`UPDATE fixed_costs SET category = ${newPath} WHERE ${where} RETURNING id, category`).bind(name, ...params),
      db.prepare(listCategories).bind(userId),
    ])
    if (!renamed.meta.changes) throw new HttpError(404, 'Categoria não encontrada.')
    return json({ categories: categories.results, transactions: transactions.results, fixedCosts: fixedCosts.results })
  } catch (error) {
    if (String(error).includes('UNIQUE constraint failed')) throw new HttpError(409, 'Já existe uma categoria com esse nome.')
    throw error
  }
}

export async function finance(request: Request, url: URL, db: D1Database, userId: string) {
  if (request.method === 'GET' && url.pathname === '/api/finance') {
    const date = incomeDate()
    const [, , transactions, goals, categories, settings, fixedCosts, investments, contributions] = await db.batch<Record<string, unknown>>([
      postMonthlyIncome(db, date, userId),
      postFixedCosts(db, date, userId),
      db.prepare(listTransactions).bind(userId),
      db.prepare(`SELECT ${goalFields} FROM goals WHERE user_id = ? ORDER BY deadline, id`).bind(userId),
      db.prepare(listCategories).bind(userId),
      incomeSettings(db, userId),
      fixedCostsQuery(db, userId),
      db.prepare(`SELECT ${investmentFields} FROM investments WHERE user_id = ? ORDER BY name COLLATE NOCASE, id`).bind(userId),
      investmentContributionsQuery(db, userId),
    ])
    return json({
      transactions: (transactions.results as TransactionRow[]).map(transaction),
      goals: goals.results, categories: categories.results, monthlyIncome: formatIncomeSettings(settings.results),
      fixedCosts: formatFixedCosts(fixedCosts.results),
      investments: investments.results,
      investmentContributions: contributions.results,
    })
  }

  if (url.pathname.startsWith('/api/fixed-costs')) {
    const result = await changeFixedCost(request, db, userId, db.prepare(listTransactions).bind(userId))
    return json({ fixedCosts: result.fixedCosts, transactions: (result.transactions as TransactionRow[]).map(transaction) },
      request.method === 'POST' ? 201 : 200)
  }

  const contributionRoute = /^\/api\/investments\/([1-9]\d*)\/contributions$/.exec(url.pathname)
  if (contributionRoute && request.method === 'POST') {
    return addInvestmentContribution(request, db, userId, Number(contributionRoute[1]))
  }

  if (request.method === 'PUT' && url.pathname === '/api/monthly-income') {
    const body = await readBody(request)
    const cents = centsField(body.amount, 0)
    const { source, automatic, day } = body
    if (source !== 'cash' && source !== 'meal_allowance') throw new HttpError(400, 'Selecione salário ou vale-alimentação.')
    if (typeof day !== 'number' || !Number.isInteger(day) || day < 1 || day > 31) throw new HttpError(400, 'Informe um dia de 1 a 31.')
    if (typeof automatic !== 'boolean' || (automatic && cents === 0)) throw new HttpError(400, 'Informe um valor positivo para ativar o crédito automático.')
    const date = incomeDate()
    const [, , transactions, settings] = await db.batch<Record<string, unknown>>([
      storeIncomeSettings(db, userId, { source, amount: cents / 100, automatic, day }, cents, date),
      postMonthlyIncome(db, date, userId),
      db.prepare(listTransactions).bind(userId),
      incomeSettings(db, userId),
    ])
    return json({ transactions: (transactions.results as TransactionRow[]).map(transaction), monthlyIncome: formatIncomeSettings(settings.results) })
  }

  if (url.pathname === '/api/categories' && (request.method === 'PUT' || request.method === 'DELETE')) {
    return manageCategory(request, db, userId)
  }

  if (request.method === 'POST' && url.pathname === '/api/categories') {
    const body = await readBody(request)
    const group = categoryField(body.group, 'o nome do grupo')
    const subgroup = body.subgroup === '' ? '' : categoryField(body.subgroup, 'o nome do subgrupo')
    const insert = db.prepare('INSERT INTO transaction_categories (user_id, group_name, subgroup_name) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
    const operations = [insert.bind(userId, group, '')]
    if (subgroup) operations.push(insert.bind(userId, group, subgroup))
    const results = await db.batch(operations)
    if (!results.at(-1)?.meta.changes) throw new HttpError(409, subgroup ? 'Este subgrupo já existe.' : 'Este grupo já existe.')
    return json({ group, subgroup }, 201)
  }

  const match = /^\/api\/(transactions|goals|investments)(?:\/([1-9]\d*))?(\/favorite)?$/.exec(url.pathname)
  if (!match) throw new HttpError(404, 'Rota inexistente.')
  const [, table, itemId, favoriteRoute] = match
  const id = itemId ? Number(itemId) : null
  if (id !== null && !Number.isSafeInteger(id)) throw new HttpError(404, 'Registro não encontrado.')
  const isTransaction = table === 'transactions'
  const fields = isTransaction ? transactionFields : table === 'investments' ? investmentFields : goalFields
  const editable = isTransaction ? ' AND investment_contribution_id IS NULL' : ''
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
    const result = await db.prepare(`DELETE FROM ${table} WHERE id = ? AND user_id = ?${editable}`).bind(id, userId).run()
    if (!result.meta.changes) {
      if (isTransaction) return transactionChangeError(db, userId, id)
      throw new HttpError(404, 'Registro não encontrado.')
    }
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
    columns = 'kind,description,date,amount_cents,fixed'
    values = [
      body.kind, textField(body.description, 'uma descrição', 120),
      dateField(body.date), centsField(body.amount, 1), Number(body.kind === 'expense' && body.fixed),
    ]
    if (id === null || body.category !== undefined) {
      columns += ',category'
      values.push(optionalTextField(body.category, 'uma categoria', categoryPathLimit))
    }
    if (body.source !== undefined) {
      columns += ',source'
      values.push(walletField(body.source))
    }
  } else if (table === 'investments') {
    columns = 'name,invested_cents,current_cents'
    values = [textField(body.name, 'um nome', 100), centsField(body.invested, 1), centsField(body.current, 0)]
  } else {
    columns = 'name,deadline,saved_cents,target_cents'
    values = [
      textField(body.name, 'um nome', 100), dateField(body.deadline), centsField(body.saved, 0), centsField(body.target, 1),
    ]
  }
  const row = id === null
    ? await db.prepare(`INSERT INTO ${table} (user_id,${columns}) VALUES (?,${values.map(() => '?').join(',')}) RETURNING ${fields}`)
      .bind(userId, ...values).first<TransactionRow>()
    : await db.prepare(`UPDATE ${table} SET ${columns.split(',').map(column => `${column} = ?`).join(',')} WHERE id = ? AND user_id = ?${editable} RETURNING ${fields}`)
      .bind(...values, id, userId).first<TransactionRow>()
  if (!row) {
    if (isTransaction && id !== null) return transactionChangeError(db, userId, id)
    throw new HttpError(404, 'Registro não encontrado.')
  }
  return json(isTransaction ? transaction(row) : row, id === null ? 201 : 200)
}
