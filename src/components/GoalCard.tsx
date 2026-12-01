import type { Goal } from '../data/types'
import { currency } from '../data/format'

type Props = { goal: Goal; onEdit: (item: Goal) => void; onDelete: (item: Goal) => void }

export default function GoalCard({ goal, onEdit, onDelete }: Props) {
  const progress = Math.round(goal.saved / goal.target * 100)
  return (
    <li className="goal">
      <div><h3>{goal.name}</h3><span className="deadline">até <time dateTime={goal.deadline}>{goal.deadline.split('-').reverse().join('/')}</time></span></div>
      <p><span><strong>{currency(goal.saved)}</strong> de {currency(goal.target)}</span><strong className="blue">{progress}%</strong></p>
      <progress value={Math.min(progress, 100)} max="100" aria-label={`Progresso: ${goal.name}`}>{progress}%</progress>
      <div className="goal-actions">
        <button className="text-button" type="button" onClick={() => onEdit(goal)}>Editar<span className="sr-only"> {goal.name}</span></button>
        <button className="text-button" type="button" onClick={() => onDelete(goal)}>Excluir<span className="sr-only"> {goal.name}</span></button>
      </div>
    </li>
  )
}
