import { useState, type FormEvent } from 'react'
import { api, errorMessage, type AuthResult } from '../data/api'
import { maxPasswordLength, minPinLength, pinPattern } from '../data/pin'

type Mode = 'login' | 'register' | 'recover'
const labels: Record<Mode, string> = {
  login: 'Entrar',
  register: 'Criar conta',
  recover: 'Recuperar acesso',
}

export function AccountScreen({ onSignIn }: { onSignIn: (result: AuthResult) => void }) {
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  function switchMode(next: Mode) {
    setMode(next)
    setError('')
    setShowPassword(false)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const password = form.get('password')
    if (mode !== 'login' && password !== form.get('confirmation')) {
      setError('As senhas precisam ser iguais.')
      return
    }
    setError('')
    setBusy(true)
    try {
      const data = mode === 'recover'
        ? { email, newPassword: password, recoveryCode: form.get('recoveryCode') }
        : { email, password }
      onSignIn(await api<AuthResult>(`auth/${mode}`, 'POST', data))
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="account-page">
      <section className="panel account-card" aria-labelledby="account-title">
        <span className="account-brand">Gestor Financeiro</span>
        <h1 id="account-title">{labels[mode]}</h1>
        {mode === 'recover' && <p>Use o código de recuperação que você guardou ao criar a conta ou trocar a senha.</p>}
        <form key={mode} className="app-form" onSubmit={submit}>
          <label>E-mail
            <input name="email" type="email" autoComplete="username" required maxLength={254}
              autoCapitalize="none" spellCheck={false} value={email} onChange={event => setEmail(event.target.value)} />
          </label>
          {mode === 'recover' && <label>Código de recuperação
            <input name="recoveryCode" required maxLength={48} autoComplete="off" spellCheck={false} autoCapitalize="none" />
          </label>}
          <label>{mode === 'recover' ? 'Nova senha' : 'Senha'}
            <input name="password" type={showPassword ? 'text' : 'password'} required
              maxLength={maxPasswordLength}
              minLength={mode === 'login' ? undefined : minPinLength}
              pattern={mode === 'login' ? undefined : pinPattern}
              inputMode={mode === 'login' ? undefined : 'numeric'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              aria-describedby={mode === 'login' ? undefined : 'password-hint'} />
          </label>
          {mode !== 'login' && <>
            <p id="password-hint" className="form-hint">Use pelo menos {minPinLength} dígitos.</p>
            <label>Confirmar senha
              <input name="confirmation" type={showPassword ? 'text' : 'password'} required
                minLength={minPinLength} maxLength={maxPasswordLength} pattern={pinPattern}
                inputMode="numeric" autoComplete="new-password" />
            </label>
          </>}
          <label className="check-field">
            <input type="checkbox" checked={showPassword} onChange={event => setShowPassword(event.target.checked)} />
            Mostrar senha
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="header-button button-main" disabled={busy} type="submit">
            {busy ? 'Aguarde…' : labels[mode]}
          </button>
        </form>
        <div className="account-links">
          {mode === 'login' ? <>
            <button className="text-button" type="button" disabled={busy} onClick={() => switchMode('register')}>Criar conta</button>
            <button className="text-button" type="button" disabled={busy} onClick={() => switchMode('recover')}>Esqueci minha senha</button>
          </> : <button className="text-button" type="button" disabled={busy} onClick={() => switchMode('login')}>Voltar ao login</button>}
        </div>
      </section>
    </main>
  )
}

export function RecoveryCode({ code, onDone }: { code: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  async function copy(event: React.MouseEvent<HTMLButtonElement>) {
    const field = event.currentTarget.form?.elements.namedItem('code')
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      if (field instanceof HTMLInputElement) { field.focus(); field.select() }
    }
  }
  return (
    <main className="account-page">
      <section className="panel account-card" aria-labelledby="recovery-title">
        <h1 id="recovery-title">Guarde seu código de recuperação</h1>
        <p>Você precisará dele se esquecer sua senha. Salve em um lugar seguro. Este código aparece apenas agora.</p>
        <form className="app-form" onSubmit={event => { event.preventDefault(); onDone() }}>
          <label>Código de recuperação
            <input name="code" className="recovery-code" readOnly value={code} spellCheck={false} />
          </label>
          <button className="header-button" type="button" onClick={copy}>Copiar código</button>
          {copied && <p role="status">Código copiado.</p>}
          <label className="check-field"><input type="checkbox" required />Guardei meu código</label>
          <button className="header-button button-main" type="submit">Continuar para o painel</button>
        </form>
      </section>
    </main>
  )
}
