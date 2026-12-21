import type { CategoryGroup, Transaction, TransactionCategory } from './types'

export const categoryNameLimit = 64
export const categoryPathLimit = categoryNameLimit * 2 + 3
export const uncategorizedLabel = 'Sem categoria'

export function categoryPath(group: string, subgroup: string) {
  return subgroup ? `${group} › ${subgroup}` : group
}

export function categoryParts(path: string): TransactionCategory {
  const [group, ...parts] = path.split('›')
  return { group: group.trim(), subgroup: parts.join('›').trim() }
}

export function categoryKey(name: string) {
  return name.replace(/[A-Z]/g, letter => letter.toLowerCase())
}

export function groupCategories(saved: TransactionCategory[], transactions: Pick<Transaction, 'category'>[]): CategoryGroup[] {
  const groups = new Map<string, CategoryGroup>()
  const knownCategories = transactions.map(({ category }) => categoryParts(category))

  for (const { group, subgroup } of [...saved, ...knownCategories]) {
    if (!group) continue
    const key = categoryKey(group)
    const current = groups.get(key) ?? { name: group, subgroups: [] }
    if (subgroup && !current.subgroups.some(name => categoryKey(name) === categoryKey(subgroup))) {
      current.subgroups.push(subgroup)
    }
    groups.set(key, current)
  }

  return [...groups.values()]
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    .map(group => ({ ...group, subgroups: group.subgroups.sort((a, b) => a.localeCompare(b, 'pt-BR')) }))
}
