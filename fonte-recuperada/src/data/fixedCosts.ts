import type { FixedCost } from './types'

export const fixedCostNameLimit = 96
export const maxInstallments = 360

export function remainingInstallments(cost: FixedCost) {
  return cost.installments === null ? null : Math.max(0, cost.installments - cost.previouslyPaid - cost.months.length)
}
