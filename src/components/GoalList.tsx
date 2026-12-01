import type { Goal, Transaction } from '../data/types'
import GoalCard from './GoalCard'
import FixedCosts from './FixedCosts'

type Props = {
  goals: Goal[]
  transactions: Transaction[]
  monthlyIncome: number | null
  onAdd: () => void
  onEdit: (item: Goal) => void
  onDelete: (item: Goal) => void
}

export default function GoalList({ goals, transactions, monthlyIncome, onAdd, onEdit, onDelete }: Props) {
  return (
    <aside className="panel goals-area" aria-labelledby="goals-title">
      <div className="section-heading"><h2 id="goals-title">Metas</h2><button className="header-button" type="button" onClick={onAdd}>Nova meta</button></div>
      {goals.length === 0 && <p className="empty-state">Nenhuma meta cadastrada.</p>}
      <ul className="goals-list">{goals.map(goal => <GoalCard key={goal.id} goal={goal} onEdit={onEdit} onDelete={onDelete} />)}</ul>
      <FixedCosts transactions={transactions} monthlyIncome={monthlyIncome} />
    </aside>
  )
}
