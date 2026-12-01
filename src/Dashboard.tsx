import { useEffect, useEffectEvent, useState } from 'react'
import { Link, Route, Routes, useNavigate } from 'react-router-dom'
import Header from './components/Header'
import Summary from './components/Summary'
import TransactionList from './components/TransactionList'
import TransactionDetail from './components/TransactionDetail'
import LoadingSkeleton from './components/LoadingSkeleton'
import GoalList from './components/GoalList'
import Report from './components/Report'
import Footer from './components/Footer'
import MonthPicker from './components/MonthPicker'
import { Dialog, GoalForm, ProfileForm, TransactionForm } from './components/FinanceForms'
import { api, ApiError, errorMessage, type Account, type AuthResult, type FinanceData } from './data/api'
import { filterTransactions, getMonth, summarizeTransactions } from './data/finance'
import type { Goal, Transaction, TransactionFilter } from './data/types'
import type { ReactNode } from 'react'

type Editor =
  | { type: 'transaction'; item?: Transaction }
  | { type: 'goal'; item?: Goal }
  | { type: 'delete'; resource: 'transactions' | 'goals'; id: number; itemName: string }
  | { type: 'profile' }

const emptyData: FinanceData = { transactions: [], goals: [] }

function today() {
  const date = new Date()
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(value => String(value).padStart(2, '0')).join('-')
}

function sortedTransactions(transactions: Transaction[], item: Transaction) {
  return [item, ...transactions.filter(other => other.id !== item.id)]
    .sort((first, second) => second.date.localeCompare(first.date) || second.id - first.id)
}

export default function Dashboard({ account, darkMode, onToggleTheme, onAuth, onLogout }: {
  account: Account
  darkMode: boolean
  onToggleTheme: () => void
  onAuth: (result: AuthResult) => void
  onLogout: () => void
}) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<TransactionFilter>('all')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [monthKey, setMonthKey] = useState(today().slice(0, 7))
  const [{ transactions, goals }, setData] = useState<FinanceData>(emptyData)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState('')
  const navigate = useNavigate()
  const expireSession = useEffectEvent(onLogout)

  useEffect(() => {
    const controller = new AbortController()
    async function fetchData() {
      try {
        const data = await api<FinanceData>('finance', 'GET', undefined, controller.signal)
        if (!controller.signal.aborted) setData(data)
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && error.status === 401) expireSession()
        else setLoadError(errorMessage(error))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void fetchData()
    return () => controller.abort()
  }, [attempt])

  function open(next: Editor | null) {
    setSaveError('')
    setEditor(next)
  }

  function retry() {
    setLoading(true)
    setLoadError('')
    setAttempt(current => current + 1)
  }

  async function save(task: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setSaveError('')
    try {
      await task()
      setEditor(null)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onLogout()
      else setSaveError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  function saveTransaction(item: Omit<Transaction, 'id' | 'favorite'>, id?: number) {
    void save(async () => {
      const result = await api<Transaction>(id ? `transactions/${id}` : 'transactions', id ? 'PUT' : 'POST', item)
      setData(current => ({ ...current, transactions: sortedTransactions(current.transactions, result) }))
      setMonthKey(result.date.slice(0, 7))
      if (!id) {
        setSearch('')
        setFilter('all')
        setFavoritesOnly(false)
        void navigate('/')
      }
    })
  }

  function saveGoal(item: Omit<Goal, 'id'>, id?: number) {
    void save(async () => {
      const result = await api<Goal>(id ? `goals/${id}` : 'goals', id ? 'PUT' : 'POST', item)
      setData(current => ({
        ...current,
        goals: [result, ...current.goals.filter(goal => goal.id !== result.id)]
          .sort((first, second) => first.deadline.localeCompare(second.deadline) || first.id - second.id),
      }))
    })
  }

  function toggleFavorite(id: number) {
    const item = transactions.find(transaction => transaction.id === id)
    if (!item) return
    void save(async () => {
      const result = await api<Transaction>(`transactions/${id}/favorite`, 'PATCH', { favorite: !item.favorite })
      setData(current => ({ ...current, transactions: sortedTransactions(current.transactions, result) }))
    })
  }

  function remove(item: Extract<Editor, { type: 'delete' }>) {
    void save(async () => {
      await api(`${item.resource}/${item.id}`, 'DELETE')
      if (item.resource === 'goals') {
        setData(current => ({ ...current, goals: current.goals.filter(goal => goal.id !== item.id) }))
      } else {
        setData(current => ({ ...current, transactions: current.transactions.filter(transaction => transaction.id !== item.id) }))
        void navigate('/')
      }
    })
  }

  const month = getMonth(transactions, monthKey)
  const monthly = transactions.filter(transaction => transaction.date.startsWith(month.key))
  const favorites = transactions.filter(transaction => transaction.favorite).map(transaction => transaction.id)
  const visible = filterTransactions(monthly, search, filter, favoritesOnly ? favorites : null)
  const isFiltered = Boolean(search.trim()) || filter !== 'all' || favoritesOnly
  const monthlyTotals = summarizeTransactions(monthly)
  const visibleTotals = isFiltered ? summarizeTransactions(visible) : monthlyTotals
  const categories = [...new Set(transactions.map(transaction => transaction.category))].sort((a, b) => a.localeCompare(b, 'pt-BR'))

  let status: ReactNode = null
  if (loading) status = <LoadingSkeleton />
  else if (loadError) status = (
    <section className="panel load-error">
      <h2>Dados indisponíveis</h2>
      <p role="alert">{loadError}</p>
      <button className="header-button" type="button" onClick={retry}>Tentar novamente</button>
    </section>
  )

  let dialog: { title: string; content: ReactNode } | null = null
  if (editor?.type === 'transaction') {
    dialog = {
      title: editor.item ? 'Editar transação' : 'Nova transação',
      content: <TransactionForm item={editor.item} today={today()} busy={busy} categories={categories}
        onSave={item => saveTransaction(item, editor.item?.id)} />,
    }
  } else if (editor?.type === 'goal') {
    dialog = {
      title: editor.item ? 'Editar meta' : 'Nova meta',
      content: <GoalForm item={editor.item} busy={busy} onSave={item => saveGoal(item, editor.item?.id)} />,
    }
  } else if (editor?.type === 'delete') {
    dialog = {
      title: editor.resource === 'goals' ? 'Excluir meta' : 'Excluir transação',
      content: <>
        <p>Deseja excluir <strong>{editor.itemName}</strong>?</p>
        <div className="form-actions">
          <button className="header-button" type="button" disabled={busy} onClick={() => open(null)}>Cancelar</button>
          <button className="header-button button-danger" type="button" disabled={busy} onClick={() => remove(editor)}>Excluir</button>
        </div>
      </>,
    }
  } else if (editor?.type === 'profile') {
    dialog = {
      title: 'Minha conta',
      content: <ProfileForm account={account} busy={busy} setBusy={setBusy} onLogout={onLogout} onChange={onAuth} />,
    }
  }

  return (
    <>
      <a className="skip-link" href="#conteudo" onClick={event => {
        event.preventDefault()
        document.getElementById('conteudo')?.focus()
      }}>Pular para o conteúdo</a>
      <Header darkMode={darkMode} onToggleTheme={onToggleTheme} onProfile={() => open({ type: 'profile' })} />
      <main id="conteudo" className="page" tabIndex={-1}>
        {!dialog && saveError && <p className="form-error" role="alert">{saveError}</p>}
        <Routes>
          <Route path="/" element={status ?? (
            <section id="visao-geral" aria-labelledby="overview-title">
              <div className="dashboard-heading">
                <h1 id="overview-title">Visão geral</h1>
                <MonthPicker month={month} label="Mês da visão geral" onChange={setMonthKey} />
              </div>
              <Summary monthName={month.name} totals={visibleTotals} isFiltered={isFiltered} />
              <div className="dashboard">
                <TransactionList transactions={visible} totalCount={monthly.length} monthLabel={month.label}
                  search={search} filter={filter} onSearchChange={setSearch} onFilterChange={setFilter}
                  favorites={favorites} favoritesOnly={favoritesOnly} onFavoritesOnlyChange={setFavoritesOnly}
                  onToggleFavorite={toggleFavorite} busy={busy} onAdd={() => open({ type: 'transaction' })} />
                <GoalList goals={goals} transactions={monthly} monthlyIncome={monthlyTotals.income}
                  onAdd={() => open({ type: 'goal' })} onEdit={item => open({ type: 'goal', item })}
                  onDelete={item => open({ type: 'delete', resource: 'goals', id: item.id, itemName: item.name })} />
              </div>
            </section>
          )} />
          <Route path="/relatorio" element={status ?? (
            <Report month={month} transactions={monthly} totals={monthlyTotals} onMonthChange={setMonthKey} />
          )} />
          <Route path="/transacao/:id" element={status ?? (
            <TransactionDetail transactions={transactions} favorites={favorites} onToggleFavorite={toggleFavorite} busy={busy}
              onEdit={item => open({ type: 'transaction', item })}
              onDelete={item => open({ type: 'delete', resource: 'transactions', id: item.id, itemName: item.description })} />
          )} />
          <Route path="*" element={<section className="panel"><h1>Página não encontrada</h1><Link to="/">Voltar ao painel</Link></section>} />
        </Routes>
      </main>
      <Footer />
      {dialog && <Dialog title={dialog.title} busy={busy} onClose={() => open(null)}>
        {dialog.content}
        {saveError && <p className="form-error" role="alert">{saveError}</p>}
      </Dialog>}
    </>
  )
}
