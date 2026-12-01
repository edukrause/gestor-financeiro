import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { api, errorMessage, type Account, type AuthResult } from '../data/api'
import { maxPasswordLength, minPinLength, pinPattern } from '../data/pin'
import type { Goal, Transaction } from '../data/types'

export function Dialog({ title, busy, onClose, children }: {
  title: string
  busy: boolean
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog className="app-dialog" ref={ref} aria-labelledby="dialog-title" onCancel={event => {
      event.preventDefault()
      if (!busy) onClose()
    }}>
      <div className="dialog-heading">
        <h2 id="dialog-title">{title}</h2>
        <button className="header-button" type="button" disabled={busy} onClick={onClose}>Fechar</button>
      </div>
      {children}
    </dialog>
  )
}

function amount(value: FormDataEntryValue | null) {
  const raw = typeof value === 'string' ? value.trim() : ''
  return /^\d{1,9}([,.]\d{1,2})?$/.test(raw) ? Number(raw.replace(',', '.')) : null
}

function moneyField(value: number | undefined) {
  return value === undefined ? '' : value.toFixed(2).replace('.', ',')
}

export function TransactionForm({ item, today, categories, busy, onSave }: {
  item?: Transaction
  today: string
  categories: string[]
  busy: boolean
  onSave: (item: Omit<Transaction, 'id' | 'favorite'>) => void
}) {
  const [kind, setKind] = useState<Transaction['kind']>(item?.kind ?? 'expense')
  const [error, setError] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const value = amount(data.get('amount'))
    if (value === null || value <= 0) {
      setError('Informe um valor positivo com até duas casas decimais.')
      return
    }
    setError('')
    onSave({
      kind, amount: value, description: String(data.get('description')), category: String(data.get('category')),
      date: String(data.get('date')), fixed: kind === 'expense' && data.has('fixed'),
    })
  }
  return (
    <form className="app-form" onSubmit={submit}>
      <label>Tipo
        <select name="kind" value={kind} onChange={event => setKind(event.target.value as Transaction['kind'])}>
          <option value="expense">Saída</option><option value="income">Entrada</option>
        </select>
      </label>
      <label>Descrição<input name="description" required maxLength={120} defaultValue={item?.description} /></label>
      <label>Categoria<input name="category" list="finance-categories" required maxLength={64} defaultValue={item?.category} /></label>
      <datalist id="finance-categories">{categories.map(category => <option key={category} value={category} />)}</datalist>
      <div className="form-row">
        <label>Valor (R$)<input name="amount" inputMode="decimal" required maxLength={12} defaultValue={moneyField(item?.amount)} /></label>
        <label>Data<input name="date" type="date" required min="1900-01-01" max="9999-12-31" defaultValue={item?.date ?? today} /></label>
      </div>
      {kind === 'expense' && <label className="check-field">
        <input name="fixed" type="checkbox" defaultChecked={item?.fixed} />Despesa fixa
      </label>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="header-button button-main" type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Salvar transação'}</button>
    </form>
  )
}

export function GoalForm({ item, busy, onSave }: {
  item?: Goal
  busy: boolean
  onSave: (item: Omit<Goal, 'id'>) => void
}) {
  const [error, setError] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const saved = amount(data.get('saved'))
    const target = amount(data.get('target'))
    if (saved === null || target === null || target <= 0) {
      setError('Informe um valor guardado válido e um objetivo maior que zero.')
      return
    }
    setError('')
    onSave({ name: String(data.get('name')), deadline: String(data.get('deadline')), saved, target })
  }
  return (
    <form className="app-form" onSubmit={submit}>
      <label>Nome da meta<input name="name" required maxLength={100} defaultValue={item?.name} /></label>
      <label>Prazo<input name="deadline" type="date" required min="1900-01-01" max="9999-12-31" defaultValue={item?.deadline} /></label>
      <div className="form-row">
        <label>Objetivo (R$)<input name="target" inputMode="decimal" required maxLength={12} defaultValue={moneyField(item?.target)} /></label>
        <label>Já guardado (R$)<input name="saved" inputMode="decimal" required maxLength={12} defaultValue={moneyField(item?.saved ?? 0)} /></label>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="header-button button-main" type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Salvar meta'}</button>
    </form>
  )
}

export function ProfileForm({ account, busy, onChange, onLogout, setBusy }: {
  account: Account
  busy: boolean
  onChange: (result: AuthResult) => void
  onLogout: () => void
  setBusy: (value: boolean) => void
}) {
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const newPassword = data.get('newPassword')
    if (newPassword !== data.get('confirmation')) {
      setError('As senhas precisam ser iguais.')
      return
    }
    setBusy(true)
    setError('')
    try {
      onChange(await api<AuthResult>('auth/change-password', 'POST', { password: data.get('password'), newPassword }))
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }
  async function logout() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await api('auth/logout', 'POST')
      onLogout()
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }
  return <>
    <p className="profile-email">{account.email}</p>
    <form className="app-form" onSubmit={submit}>
      <label>Senha atual<input name="password" type="password" required maxLength={maxPasswordLength} autoComplete="current-password" /></label>
      <label>Nova senha<input name="newPassword" type="password" required minLength={minPinLength} maxLength={maxPasswordLength}
        pattern={pinPattern} inputMode="numeric" autoComplete="new-password" aria-describedby="profile-hint" /></label>
      <p id="profile-hint" className="form-hint">Use pelo menos {minPinLength} dígitos. Os outros dispositivos sairão da conta.</p>
      <label>Confirmar nova senha<input name="confirmation" type="password" required minLength={minPinLength} maxLength={maxPasswordLength}
        pattern={pinPattern} inputMode="numeric" autoComplete="new-password" /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button className="header-button button-main" type="submit" disabled={busy}>Trocar senha</button>
        <button className="header-button" type="button" disabled={busy} onClick={() => void logout()}>Sair da conta</button>
      </div>
    </form>
  </>
}
