import { auth, getUser } from './auth'
import { finance } from './finance'
import { HttpError, json, type Env } from './http'
import { incomeDate, postMonthlyIncome } from './monthlyIncome'
import { postFixedCosts } from './fixedCosts'

export default {
  async scheduled(controller, env) {
    const date = incomeDate(controller.scheduledTime)
    await env.DB.batch([postMonthlyIncome(env.DB, date), postFixedCosts(env.DB, date)])
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    try {
      const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/')
      if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
        if (isApi) throw new HttpError(400, 'Acesse o aplicativo por HTTPS.')
        url.protocol = 'https:'
        return Response.redirect(url.toString(), 308)
      }
      if (!isApi) return await env.ASSETS.fetch(request)
      if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) {
        throw new HttpError(403, 'A solicitação precisa ser enviada pelo Gestor Financeiro.')
      }
      if (url.pathname.startsWith('/api/auth/')) return await auth(request, url, env, ctx)
      const user = await getUser(request, url, env.DB)
      if (!user) throw new HttpError(401, 'Entre na sua conta para continuar.')
      return await finance(request, url, env.DB, user.id)
    } catch (error) {
      if (error instanceof HttpError) {
        const headers = error.retryAfter === undefined ? undefined : { 'Retry-After': String(error.retryAfter) }
        return json({ error: error.message }, error.status, headers)
      }
      console.error('Falha ao processar a API do Gestor Financeiro', error)
      return json({ error: 'Serviço temporariamente indisponível. Tente novamente.' }, 500)
    }
  },
} satisfies ExportedHandler<Env>
