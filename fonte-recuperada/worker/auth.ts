import { HttpError, json, readBody, type Env } from './http'
import { maxPasswordLength, minPasswordLength } from '../src/data/password'

type Account = {
  id: string
  email: string
  password_salt: string
  password_hash: string
  recovery_hash: string
  auth_version: number
}

const encoder = new TextEncoder()
const sessionSeconds = 14 * 24 * 60 * 60
const passwordWindowSeconds = 15 * 60
const passwordAttemptLimit = 5
const tokenPattern = /^[A-Za-z0-9_-]{43}$/
const dummySalt = 'AAAAAAAAAAAAAAAAAAAAAA'
const dummyHash = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

function base64url(bytes: ArrayBuffer | Uint8Array) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  return btoa(String.fromCharCode(...view))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function randomToken(bytes: number) {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)))
}

async function sha256(value: string) {
  return base64url(await crypto.subtle.digest('SHA-256', encoder.encode(value)))
}

function equal(left: string, right: string) {
  return crypto.subtle.timingSafeEqual(encoder.encode(left), encoder.encode(right))
}

async function hashPassword(password: string, salt: string, env: Env) {
  if (!env.AUTH_PEPPER || env.AUTH_PEPPER.length < 32) {
    throw new HttpError(503, 'O login está temporariamente indisponível.')
  }
  const pepper = await crypto.subtle.importKey(
    'raw', encoder.encode(env.AUTH_PEPPER), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  )
  const input = await crypto.subtle.sign('HMAC', pepper, encoder.encode(password))
  const key = await crypto.subtle.importKey('raw', input, 'PBKDF2', false, ['deriveBits'])
  return base64url(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: encoder.encode(salt), iterations: 100_000, hash: 'SHA-256' }, key, 256,
  ))
}

function readEmail(value: unknown) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Informe um e-mail válido.')
  }
  return email
}

function readPassword(value: unknown) {
  if (typeof value !== 'string' || !value || value.length > maxPasswordLength) {
    throw new HttpError(400, 'Informe a sua senha.')
  }
  return value
}

function readNewPassword(value: unknown) {
  if (typeof value !== 'string' || value.length < minPasswordLength || value.length > maxPasswordLength) {
    throw new HttpError(400, `Use de ${minPasswordLength} a ${maxPasswordLength} caracteres na senha.`)
  }
  if (/[\r\n]/.test(value)) throw new HttpError(400, 'A senha não pode incluir quebras de linha.')
  return value
}

function cookieName(url: URL) {
  return url.protocol === 'https:' ? '__Host-gestor_session' : 'gestor_session_dev'
}

function cookie(url: URL, token = '', maxAge = 0) {
  return `${cookieName(url)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${url.protocol === 'https:' ? '; Secure' : ''}`
}

async function readSessionHash(request: Request, url: URL) {
  const prefix = `${cookieName(url)}=`
  const value = request.headers.get('Cookie')?.split(';').map(item => item.trim())
    .find(item => item.startsWith(prefix))?.slice(prefix.length) ?? ''
  return tokenPattern.test(value) ? sha256(value) : null
}

export async function getUser(request: Request, url: URL, db: D1Database) {
  const hash = await readSessionHash(request, url)
  if (!hash) return null
  return db.prepare(`
    SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND s.auth_version = u.auth_version
  `).bind(hash, Date.now()).first<{ id: string; email: string }>()
}

async function newSession(db: D1Database, userId: string, authVersion: number) {
  const token = randomToken(32)
  const insert = db.prepare(`
    INSERT INTO sessions (token_hash, user_id, auth_version, expires_at)
    SELECT ?, id, auth_version, ? FROM users WHERE id = ? AND auth_version = ?
  `).bind(await sha256(token), Date.now() + sessionSeconds * 1000, userId, authVersion)
  return { token, insert }
}

function signedIn(url: URL, email: string, token: string, recoveryCode?: string, status = 200) {
  return json({ user: { email }, recoveryCode }, status, { 'Set-Cookie': cookie(url, token, sessionSeconds) })
}

async function limitAuth(env: Env, request: Request, email?: string) {
  const limiter = email === undefined ? env.AUTH_IP : env.AUTH_ACCOUNT
  const key = email === undefined ? request.headers.get('CF-Connecting-IP') ?? 'local' : await sha256(email)
  if (!(await limiter.limit({ key })).success) {
    throw new HttpError(429, 'Muitas tentativas. Aguarde um minuto e tente novamente.', 60)
  }
}

async function reservePasswordAttempt(db: D1Database, userId: string) {
  const now = Date.now()
  // D1 serializes the reservation across Cloudflare locations before checking the password.
  const reservation = await db.prepare(`
    INSERT INTO password_attempts (user_id, expires_at, attempts) VALUES (?1, ?2, 1)
    ON CONFLICT(user_id) DO UPDATE SET
      attempts = CASE WHEN expires_at <= ?3 THEN 1 ELSE attempts + 1 END,
      expires_at = CASE WHEN expires_at <= ?3 THEN excluded.expires_at ELSE expires_at END
    WHERE expires_at <= ?3 OR attempts < ?4
    RETURNING attempts
  `).bind(userId, now + passwordWindowSeconds * 1000, now, passwordAttemptLimit).first()
  if (!reservation) {
    throw new HttpError(429, 'Muitas tentativas de senha. Aguarde até 15 minutos ou recupere seu acesso.', passwordWindowSeconds)
  }
}

export async function auth(request: Request, url: URL, env: Env, ctx: ExecutionContext) {
  const { DB: db } = env
  const action = url.pathname.slice('/api/auth/'.length)
  if (request.method === 'GET' && action === 'session') {
    const user = await getUser(request, url, db)
    return json({ user: user && { email: user.email } })
  }
  if (request.method !== 'POST' || !['logout', 'register', 'login', 'recover', 'change-password'].includes(action)) {
    throw new HttpError(404, 'Rota inexistente.')
  }
  if (action === 'logout') {
    const hash = await readSessionHash(request, url)
    if (hash) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run()
    return json({ user: null }, 200, { 'Set-Cookie': cookie(url) })
  }

  const user = action === 'change-password' ? await getUser(request, url, db) : null
  if (action === 'change-password' && !user) throw new HttpError(401, 'Entre na sua conta para continuar.')
  await limitAuth(env, request)
  const body = await readBody(request)
  const email = user?.email ?? readEmail(body.email)
  await limitAuth(env, request, email)

  const account = await db.prepare(`
    SELECT id, email, password_salt, password_hash, recovery_hash, auth_version FROM users WHERE email = ?
  `).bind(email).first<Account>()

  if (action === 'register') {
    const password = readNewPassword(body.password)
    const salt = randomToken(16)
    const recoveryCode = randomToken(32)
    const [passwordHash, recoveryHash] = await Promise.all([hashPassword(password, salt, env), sha256(recoveryCode)])
    if (account) throw new HttpError(409, 'Use outro e-mail ou entre com sua conta existente.')
    const id = crypto.randomUUID()
    const { token, insert } = await newSession(db, id, 1)
    const [created] = await db.batch([
      db.prepare(`
        INSERT INTO users (id, email, password_salt, password_hash, recovery_hash)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING
      `).bind(id, email, salt, passwordHash, recoveryHash),
      insert,
    ])
    if (!created.meta.changes) throw new HttpError(409, 'Use outro e-mail ou entre com sua conta existente.')
    return signedIn(url, email, token, recoveryCode, 201)
  }

  if (action === 'login' || action === 'change-password') {
    const password = readPassword(body.password)
    if (account) await reservePasswordAttempt(db, account.id)
    const hash = await hashPassword(password, account?.password_salt ?? dummySalt, env)
    if (!equal(hash, account?.password_hash ?? dummyHash) || !account) {
      throw new HttpError(401, action === 'login' ? 'E-mail ou senha inválidos.' : 'A senha atual está incorreta.')
    }
    if (action === 'login') {
      const { token, insert } = await newSession(db, account.id, account.auth_version)
      const [created] = await db.batch([
        insert,
        db.prepare(`
          DELETE FROM password_attempts WHERE user_id = ?
          AND EXISTS (SELECT 1 FROM users WHERE id = ? AND auth_version = ?)
        `).bind(account.id, account.id, account.auth_version),
      ])
      if (!created.meta.changes) throw new HttpError(401, 'E-mail ou senha inválidos.')
      ctx.waitUntil(db.prepare(`
        DELETE FROM sessions WHERE token_hash IN (
          SELECT token_hash FROM sessions WHERE expires_at <= ? LIMIT 100
        )
      `).bind(Date.now()).run().catch(() => {}))
      return signedIn(url, email, token)
    }
  }

  if (action === 'recover') {
    const candidate = typeof body.recoveryCode === 'string' ? body.recoveryCode.trim() : ''
    const validCode = tokenPattern.test(candidate)
    const hash = await sha256(validCode ? candidate : dummyHash)
    if (!equal(hash, account?.recovery_hash ?? dummyHash) || !validCode || !account) {
      throw new HttpError(401, 'E-mail ou código de recuperação inválidos.')
    }
  }

  if (!account) throw new HttpError(401, 'Entre na sua conta para continuar.')
  const password = readNewPassword(body.newPassword)
  const salt = randomToken(16)
  const recoveryCode = randomToken(32)
  const [passwordHash, recoveryHash] = await Promise.all([hashPassword(password, salt, env), sha256(recoveryCode)])
  const version = account.auth_version + 1
  const token = randomToken(32)
  const [updated, , issued] = await db.batch([
    db.prepare(`
      UPDATE users SET password_salt = ?, password_hash = ?, recovery_hash = ?, auth_version = ?
      WHERE id = ? AND auth_version = ?
    `).bind(salt, passwordHash, recoveryHash, version, account.id, account.auth_version),
    db.prepare(`
      DELETE FROM sessions WHERE user_id = ? AND auth_version < ?
      AND EXISTS (SELECT 1 FROM users WHERE id = ? AND password_hash = ?)
    `).bind(account.id, version, account.id, passwordHash),
    db.prepare(`
      INSERT INTO sessions (token_hash, user_id, auth_version, expires_at)
      SELECT ?, id, auth_version, ? FROM users WHERE id = ? AND password_hash = ?
    `).bind(await sha256(token), Date.now() + sessionSeconds * 1000, account.id, passwordHash),
    db.prepare(`
      DELETE FROM password_attempts WHERE user_id = ?
      AND EXISTS (SELECT 1 FROM users WHERE id = ? AND password_hash = ?)
    `).bind(account.id, account.id, passwordHash),
  ])
  if (!updated.meta.changes || !issued.meta.changes) {
    throw new HttpError(409, 'A senha mudou em outra sessão. Entre novamente.')
  }
  return signedIn(url, email, token, recoveryCode)
}
