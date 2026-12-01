export function readTheme(): boolean {
  try {
    return localStorage.getItem('gestor:theme') === 'dark'
  } catch {
    return false
  }
}
