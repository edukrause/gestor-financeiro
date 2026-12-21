export const transactionFields = `id, kind, description, category, date, amount_cents / 100.0 AS amount,
  fixed, favorite, source, investment_contribution_id AS investmentContributionId`

export type TransactionRow = Record<string, unknown> & { fixed: number; favorite: number }

export function transaction(row: TransactionRow) {
  return { ...row, fixed: Boolean(row.fixed), favorite: Boolean(row.favorite) }
}
