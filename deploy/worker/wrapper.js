// Camada que serve a versão nova das telas sem precisar reenviar os arquivos do site.
import original from './index.js'
import indexHtml from '../newfiles/index.html.txt'
import appJs from '../newfiles/app.js.txt'
import appCss from '../newfiles/app.css.txt'

const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}
const FILES = {
  '/assets/index-cc0fd47e.js': [appJs, 'text/javascript; charset=utf-8'],
  '/assets/index-480e66c8.css': [appCss, 'text/css; charset=utf-8'],
}

function wrapAssets(assets) {
  return {
    async fetch(input, init) {
      const request = new Request(input, init)
      const file = FILES[new URL(request.url).pathname]
      if (file) {
        return new Response(request.method === 'HEAD' ? null : file[0], {
          headers: { ...SECURITY, 'Content-Type': file[1], 'Cache-Control': 'public, max-age=31536000, immutable' },
        })
      }
      // Sem cabeçalhos condicionais: senão o aparelho recebe 304 e continua com a página antiga guardada.
      const plain = new Request(request)
      plain.headers.delete('If-None-Match')
      plain.headers.delete('If-Modified-Since')
      const response = await assets.fetch(plain)
      if (!(response.headers.get('Content-Type') || '').startsWith('text/html') || response.status !== 200) return response
      const headers = new Headers(response.headers)
      headers.delete('Content-Length')
      headers.delete('ETag')
      headers.set('Cache-Control', 'no-cache')
      return new Response(request.method === 'HEAD' ? null : indexHtml, { status: 200, headers })
    },
  }
}

// ---------- campo "Origem" dos lançamentos (coluna transactions.origin) ----------
const TX_ROUTE = /^\/api\/transactions(?:\/([1-9]\d*))?(\/favorite)?$/

function cleanOrigin(value) {
  if (typeof value !== 'string') return undefined
  return value.trim().replace(/\s+/g, ' ').slice(0, 120)
}

async function withOrigins(db, transactions) {
  const withId = transactions.filter(t => t && Number.isSafeInteger(t.id))
  if (!withId.length) return transactions
  // Os ids vieram da resposta já autenticada; a consulta fica restrita ao mesmo usuário deles.
  const { results } = await db.prepare(
    "SELECT id, origin FROM transactions WHERE origin <> '' AND user_id = (SELECT user_id FROM transactions WHERE id = ?)",
  ).bind(withId[0].id).all()
  const map = new Map(results.map(r => [r.id, r.origin]))
  return transactions.map(t => ({ ...t, origin: map.get(t.id) ?? '' }))
}

function rejson(response, body) {
  const headers = new Headers(response.headers)
  headers.delete('Content-Length')
  return new Response(JSON.stringify(body), { status: response.status, headers })
}

async function api(request, env, ctx, url) {
  const run = r => original.fetch(r, { ...env, ASSETS: wrapAssets(env.ASSETS) }, ctx)
  const route = TX_ROUTE.exec(url.pathname)
  if (request.method === 'GET' && url.pathname === '/api/finance') {
    const response = await run(request)
    if (response.status !== 200) return response
    const body = await response.json()
    if (Array.isArray(body.transactions)) body.transactions = await withOrigins(env.DB, body.transactions)
    return rejson(response, body)
  }
  if (!route || request.method === 'GET' || request.method === 'DELETE') return run(request)

  let origin
  let forward = request
  if (!route[2] && (request.method === 'POST' || request.method === 'PUT')) {
    const text = await request.text()
    try { origin = cleanOrigin(JSON.parse(text).origin) } catch { origin = undefined }
    forward = new Request(request, { body: text })
  }
  const response = await run(forward)
  if (response.status !== 200 && response.status !== 201) return response
  const row = await response.json()
  if (row && Number.isSafeInteger(row.id)) {
    if (origin !== undefined) {
      await env.DB.prepare('UPDATE transactions SET origin = ? WHERE id = ?').bind(origin, row.id).run()
      row.origin = origin
    } else {
      const found = await env.DB.prepare('SELECT origin FROM transactions WHERE id = ?').bind(row.id).first()
      row.origin = found?.origin ?? ''
    }
  }
  return rejson(response, row)
}

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/auth/')) return api(request, env, ctx, url)
    return original.fetch(request, { ...env, ASSETS: wrapAssets(env.ASSETS) }, ctx)
  },
}
