export type Env = {
  DB: D1Database
  ASSETS: Fetcher
  AUTH_IP: RateLimit
  AUTH_ACCOUNT: RateLimit
  AUTH_PEPPER?: string
}

export class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly retryAfter?: number) { super(message) }
}

export function json(data: unknown, status = 200, headers?: HeadersInit) {
  const response = Response.json(data, { status, headers })
  response.headers.set('Cache-Control', 'no-store')
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const mediaType = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  if (mediaType !== 'application/json' || !request.body) {
    throw new HttpError(415, 'Envie os dados em formato JSON.')
  }
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let raw = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > 4096) {
        await reader.cancel()
        throw new HttpError(413, 'Os dados excedem o tamanho permitido.')
      }
      raw += decoder.decode(value, { stream: true })
    }
    const result: unknown = JSON.parse(raw + decoder.decode())
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error()
    return result as Record<string, unknown>
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(400, 'Os dados enviados são inválidos.')
  } finally {
    reader.releaseLock()
  }
}
