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
  '/assets/index-f5a0fa9c.js': [appJs, 'text/javascript; charset=utf-8'],
  '/assets/index-804b9e2c.css': [appCss, 'text/css; charset=utf-8'],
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

export default {
  fetch(request, env, ctx) {
    return original.fetch(request, { ...env, ASSETS: wrapAssets(env.ASSETS) }, ctx)
  },
}
