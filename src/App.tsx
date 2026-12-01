import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AccountScreen, RecoveryCode } from './components/Account'
import Dashboard from './Dashboard'
import { api, errorMessage, type Account, type AuthResult } from './data/api'
import { readTheme } from './data/storage'
import './App.css'

export default function App() {
  const [account, setAccount] = useState<Account | null | undefined>(undefined)
  const [darkMode, setDarkMode] = useState(readTheme)
  const [recoveryCode, setRecoveryCode] = useState('')
  const [sessionError, setSessionError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const navigate = useNavigate()

  useEffect(() => {
    const controller = new AbortController()
    api<{ user: Account | null }>('auth/session', 'GET', undefined, controller.signal).then(({ user }) => {
      if (!controller.signal.aborted) setAccount(user)
    }).catch(error => {
      if (!controller.signal.aborted) setSessionError(errorMessage(error))
    })
    return () => controller.abort()
  }, [attempt])

  function toggleTheme() {
    const next = !darkMode
    setDarkMode(next)
    try { localStorage.setItem('gestor:theme', next ? 'dark' : 'light') } catch {}
  }

  function signIn(result: AuthResult) {
    setRecoveryCode(result.recoveryCode ?? '')
    setAccount(result.user)
  }

  const signOut = useCallback(() => {
    setAccount(null)
    setRecoveryCode('')
    void navigate('/', { replace: true })
  }, [navigate])

  return (
    <div className="app" data-theme={darkMode ? 'dark' : 'light'}>
      {sessionError ? <main className="account-page"><section className="panel account-card">
        <h1>Gestor Financeiro</h1>
        <p className="form-error" role="alert">{sessionError}</p>
        <button className="header-button button-main" type="button" onClick={() => {
          setSessionError('')
          setAttempt(current => current + 1)
        }}>Tentar novamente</button>
      </section></main>
      : account === undefined ? <main className="account-page"><p role="status">Verificando sessão…</p></main>
      : recoveryCode ? <RecoveryCode code={recoveryCode} onDone={() => setRecoveryCode('')} />
      : account ? <Dashboard key={account.email} account={account} darkMode={darkMode} onToggleTheme={toggleTheme}
        onAuth={signIn} onLogout={signOut} />
      : <AccountScreen onSignIn={signIn} />}
    </div>
  )
}
