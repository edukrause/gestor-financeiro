import type { Goal, Transaction } from './types'

export type Account = { email: string }
export type AuthResult = { user: Account; recoveryCode?: string }
export type FinanceData = { transactions: Transaction[]; goals: Goal[] }

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export async function api<T>(
  path: string, method = 'GET', data?: unknown, signal?: AbortSignal,
): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/${path}`, {
      method, signal, credentials: 'same-origin', cache: 'no-store',
      ...(data === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new ApiError(0, 'Não foi possível conectar. Verifique sua internet e tente novamente.')
  }
  const body = await response.json().catch(() => null)
  if (!response.ok || body === null) {
    throw new ApiError(response.status, body?.error ?? 'O serviço está indisponível. Tente novamente.')
  }
  return body as T
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : 'Algo deu errado. Tente novamente.'
}
