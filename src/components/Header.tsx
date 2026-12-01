import { Link, NavLink } from 'react-router-dom'

type Props = { darkMode: boolean; onToggleTheme: () => void; onProfile: () => void }

export default function Header({ darkMode, onToggleTheme, onProfile }: Props) {
  return (<header className="site-header">
        <div className="header-inner">
          <Link className="brand" to="/">
            <span className="brand-icon" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 9h19v20H3Z"/><path d="m5 24 7-7 5 4L29 5m-9 0h9v9"/><path d="M6 5h14"/></svg></span>Gestor Financeiro</Link>
          <nav aria-label="Navegação principal">
            <NavLink to="/" end>Visão geral</NavLink>
            <NavLink to="/relatorio">Relatório</NavLink>
          </nav>
          <div className="header-actions">
            <button className="header-button theme-toggle" type="button" onClick={onToggleTheme} aria-label={darkMode ? 'Ativar modo claro' : 'Ativar modo escuro'} aria-pressed={darkMode} title={darkMode ? 'Ativar modo claro' : 'Ativar modo escuro'}>
              {darkMode ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M20.5 14A8.5 8.5 0 0 1 10 3.5 8.5 8.5 0 1 0 20.5 14Z"/></svg>
              )}
            </button>
            <button className="header-button" type="button" onClick={onProfile}>Minha conta</button>
          </div>
        </div>
      </header>)
}
