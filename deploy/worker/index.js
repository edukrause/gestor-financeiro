var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker/http.ts
var HttpError = class extends Error {
  constructor(status, message, retryAfter) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
  status;
  retryAfter;
  static {
    __name(this, "HttpError");
  }
};
function json(data, status = 200, headers) {
  const response = Response.json(data, { status, headers });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
__name(json, "json");
function textField(value, label, max) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new HttpError(400, `Informe ${label} com at\xE9 ${max} caracteres.`);
  }
  return value.trim();
}
__name(textField, "textField");
function optionalTextField(value, label, max) {
  return value == null || typeof value === "string" && !value.trim() ? "" : textField(value, label, max);
}
__name(optionalTextField, "optionalTextField");
function walletField(value) {
  if (value !== "cash" && value !== "meal_allowance") throw new HttpError(400, "Selecione dinheiro ou vale-alimenta\xE7\xE3o.");
  return value;
}
__name(walletField, "walletField");
function dateField(value) {
  if (typeof value !== "string" || !/^(19\d{2}|[2-9]\d{3})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value) || (/* @__PURE__ */ new Date(`${value}T00:00:00Z`)).toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, "Informe uma data v\xE1lida.");
  }
  return value;
}
__name(dateField, "dateField");
function centsField(value, min) {
  const cents = typeof value === "number" ? Math.round(value * 100) : NaN;
  if (!Number.isSafeInteger(cents) || cents < min || cents > 99999999999 || value !== cents / 100) {
    throw new HttpError(400, "Informe um valor v\xE1lido em reais, com at\xE9 duas casas decimais.");
  }
  return cents;
}
__name(centsField, "centsField");
async function readBody(request) {
  const mediaType = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
  if (mediaType !== "application/json" || !request.body) {
    throw new HttpError(415, "Envie os dados em formato JSON.");
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let raw = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4096) {
        await reader.cancel();
        throw new HttpError(413, "Os dados excedem o tamanho permitido.");
      }
      raw += decoder.decode(value, { stream: true });
    }
    const result = JSON.parse(raw + decoder.decode());
    if (!result || typeof result !== "object" || Array.isArray(result)) throw new Error();
    return result;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "Os dados enviados s\xE3o inv\xE1lidos.");
  } finally {
    reader.releaseLock();
  }
}
__name(readBody, "readBody");

// src/data/password.ts
var minPasswordLength = 6;
var maxPasswordLength = 128;

// worker/auth.ts
var encoder = new TextEncoder();
var sessionSeconds = 14 * 24 * 60 * 60;
var passwordWindowSeconds = 15 * 60;
var passwordAttemptLimit = 5;
var tokenPattern = /^[A-Za-z0-9_-]{43}$/;
var dummySalt = "AAAAAAAAAAAAAAAAAAAAAA";
var dummyHash = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
function base64url(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return btoa(String.fromCharCode(...view)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
__name(base64url, "base64url");
function randomToken(bytes) {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}
__name(randomToken, "randomToken");
async function sha256(value) {
  return base64url(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}
__name(sha256, "sha256");
function equal(left, right) {
  return crypto.subtle.timingSafeEqual(encoder.encode(left), encoder.encode(right));
}
__name(equal, "equal");
async function hashPassword(password, salt, env) {
  if (!env.AUTH_PEPPER || env.AUTH_PEPPER.length < 32) {
    throw new HttpError(503, "O login est\xE1 temporariamente indispon\xEDvel.");
  }
  const pepper = await crypto.subtle.importKey(
    "raw",
    encoder.encode(env.AUTH_PEPPER),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const input = await crypto.subtle.sign("HMAC", pepper, encoder.encode(password));
  const key = await crypto.subtle.importKey("raw", input, "PBKDF2", false, ["deriveBits"]);
  return base64url(await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: encoder.encode(salt), iterations: 1e5, hash: "SHA-256" },
    key,
    256
  ));
}
__name(hashPassword, "hashPassword");
function readEmail(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, "Informe um e-mail v\xE1lido.");
  }
  return email;
}
__name(readEmail, "readEmail");
function readPassword(value) {
  if (typeof value !== "string" || !value || value.length > maxPasswordLength) {
    throw new HttpError(400, "Informe a sua senha.");
  }
  return value;
}
__name(readPassword, "readPassword");
function readNewPassword(value) {
  if (typeof value !== "string" || value.length < minPasswordLength || value.length > maxPasswordLength) {
    throw new HttpError(400, `Use de ${minPasswordLength} a ${maxPasswordLength} caracteres na senha.`);
  }
  if (/[\r\n]/.test(value)) throw new HttpError(400, "A senha n\xE3o pode incluir quebras de linha.");
  return value;
}
__name(readNewPassword, "readNewPassword");
function cookieName(url) {
  return url.protocol === "https:" ? "__Host-gestor_session" : "gestor_session_dev";
}
__name(cookieName, "cookieName");
function cookie(url, token = "", maxAge = 0) {
  return `${cookieName(url)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${url.protocol === "https:" ? "; Secure" : ""}`;
}
__name(cookie, "cookie");
async function readSessionHash(request, url) {
  const prefix = `${cookieName(url)}=`;
  const value = request.headers.get("Cookie")?.split(";").map((item) => item.trim()).find((item) => item.startsWith(prefix))?.slice(prefix.length) ?? "";
  return tokenPattern.test(value) ? sha256(value) : null;
}
__name(readSessionHash, "readSessionHash");
async function getUser(request, url, db) {
  const hash = await readSessionHash(request, url);
  if (!hash) return null;
  return db.prepare(`
    SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND s.auth_version = u.auth_version
  `).bind(hash, Date.now()).first();
}
__name(getUser, "getUser");
async function newSession(db, userId, authVersion) {
  const token = randomToken(32);
  const insert = db.prepare(`
    INSERT INTO sessions (token_hash, user_id, auth_version, expires_at)
    SELECT ?, id, auth_version, ? FROM users WHERE id = ? AND auth_version = ?
  `).bind(await sha256(token), Date.now() + sessionSeconds * 1e3, userId, authVersion);
  return { token, insert };
}
__name(newSession, "newSession");
function signedIn(url, email, token, recoveryCode, status = 200) {
  return json({ user: { email }, recoveryCode }, status, { "Set-Cookie": cookie(url, token, sessionSeconds) });
}
__name(signedIn, "signedIn");
async function limitAuth(env, request, email) {
  const limiter = email === void 0 ? env.AUTH_IP : env.AUTH_ACCOUNT;
  const key = email === void 0 ? request.headers.get("CF-Connecting-IP") ?? "local" : await sha256(email);
  if (!(await limiter.limit({ key })).success) {
    throw new HttpError(429, "Muitas tentativas. Aguarde um minuto e tente novamente.", 60);
  }
}
__name(limitAuth, "limitAuth");
async function reservePasswordAttempt(db, userId) {
  const now = Date.now();
  const reservation = await db.prepare(`
    INSERT INTO password_attempts (user_id, expires_at, attempts) VALUES (?1, ?2, 1)
    ON CONFLICT(user_id) DO UPDATE SET
      attempts = CASE WHEN expires_at <= ?3 THEN 1 ELSE attempts + 1 END,
      expires_at = CASE WHEN expires_at <= ?3 THEN excluded.expires_at ELSE expires_at END
    WHERE expires_at <= ?3 OR attempts < ?4
    RETURNING attempts
  `).bind(userId, now + passwordWindowSeconds * 1e3, now, passwordAttemptLimit).first();
  if (!reservation) {
    throw new HttpError(429, "Muitas tentativas de senha. Aguarde at\xE9 15 minutos ou recupere seu acesso.", passwordWindowSeconds);
  }
}
__name(reservePasswordAttempt, "reservePasswordAttempt");
async function auth(request, url, env, ctx) {
  const { DB: db } = env;
  const action = url.pathname.slice("/api/auth/".length);
  if (request.method === "GET" && action === "session") {
    const user2 = await getUser(request, url, db);
    return json({ user: user2 && { email: user2.email } });
  }
  if (request.method !== "POST" || !["logout", "register", "login", "recover", "change-password"].includes(action)) {
    throw new HttpError(404, "Rota inexistente.");
  }
  if (action === "logout") {
    const hash = await readSessionHash(request, url);
    if (hash) await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(hash).run();
    return json({ user: null }, 200, { "Set-Cookie": cookie(url) });
  }
  const user = action === "change-password" ? await getUser(request, url, db) : null;
  if (action === "change-password" && !user) throw new HttpError(401, "Entre na sua conta para continuar.");
  await limitAuth(env, request);
  const body = await readBody(request);
  const email = user?.email ?? readEmail(body.email);
  await limitAuth(env, request, email);
  const account = await db.prepare(`
    SELECT id, email, password_salt, password_hash, recovery_hash, auth_version FROM users WHERE email = ?
  `).bind(email).first();
  if (action === "register") {
    const password2 = readNewPassword(body.password);
    const salt2 = randomToken(16);
    const recoveryCode2 = randomToken(32);
    const [passwordHash2, recoveryHash2] = await Promise.all([hashPassword(password2, salt2, env), sha256(recoveryCode2)]);
    if (account) throw new HttpError(409, "Use outro e-mail ou entre com sua conta existente.");
    const id = crypto.randomUUID();
    const { token: token2, insert } = await newSession(db, id, 1);
    const [created] = await db.batch([
      db.prepare(`
        INSERT INTO users (id, email, password_salt, password_hash, recovery_hash)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING
      `).bind(id, email, salt2, passwordHash2, recoveryHash2),
      insert
    ]);
    if (!created.meta.changes) throw new HttpError(409, "Use outro e-mail ou entre com sua conta existente.");
    return signedIn(url, email, token2, recoveryCode2, 201);
  }
  if (action === "login" || action === "change-password") {
    const password2 = readPassword(body.password);
    if (account) await reservePasswordAttempt(db, account.id);
    const hash = await hashPassword(password2, account?.password_salt ?? dummySalt, env);
    if (!equal(hash, account?.password_hash ?? dummyHash) || !account) {
      throw new HttpError(401, action === "login" ? "E-mail ou senha inv\xE1lidos." : "A senha atual est\xE1 incorreta.");
    }
    if (action === "login") {
      const { token: token2, insert } = await newSession(db, account.id, account.auth_version);
      const [created] = await db.batch([
        insert,
        db.prepare(`
          DELETE FROM password_attempts WHERE user_id = ?
          AND EXISTS (SELECT 1 FROM users WHERE id = ? AND auth_version = ?)
        `).bind(account.id, account.id, account.auth_version)
      ]);
      if (!created.meta.changes) throw new HttpError(401, "E-mail ou senha inv\xE1lidos.");
      ctx.waitUntil(db.prepare(`
        DELETE FROM sessions WHERE token_hash IN (
          SELECT token_hash FROM sessions WHERE expires_at <= ? LIMIT 100
        )
      `).bind(Date.now()).run().catch(() => {
      }));
      return signedIn(url, email, token2);
    }
  }
  if (action === "recover") {
    const candidate = typeof body.recoveryCode === "string" ? body.recoveryCode.trim() : "";
    const validCode = tokenPattern.test(candidate);
    const hash = await sha256(validCode ? candidate : dummyHash);
    if (!equal(hash, account?.recovery_hash ?? dummyHash) || !validCode || !account) {
      throw new HttpError(401, "E-mail ou c\xF3digo de recupera\xE7\xE3o inv\xE1lidos.");
    }
  }
  if (!account) throw new HttpError(401, "Entre na sua conta para continuar.");
  const password = readNewPassword(body.newPassword);
  const salt = randomToken(16);
  const recoveryCode = randomToken(32);
  const [passwordHash, recoveryHash] = await Promise.all([hashPassword(password, salt, env), sha256(recoveryCode)]);
  const version = account.auth_version + 1;
  const token = randomToken(32);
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
    `).bind(await sha256(token), Date.now() + sessionSeconds * 1e3, account.id, passwordHash),
    db.prepare(`
      DELETE FROM password_attempts WHERE user_id = ?
      AND EXISTS (SELECT 1 FROM users WHERE id = ? AND password_hash = ?)
    `).bind(account.id, account.id, passwordHash)
  ]);
  if (!updated.meta.changes || !issued.meta.changes) {
    throw new HttpError(409, "A senha mudou em outra sess\xE3o. Entre novamente.");
  }
  return signedIn(url, email, token, recoveryCode);
}
__name(auth, "auth");

// src/data/categories.ts
var categoryNameLimit = 64;
var categoryPathLimit = categoryNameLimit * 2 + 3;

// src/data/monthlyIncome.ts
var monthlyIncomeDescriptions = {
  cash: "Sal\xE1rio",
  meal_allowance: "Cr\xE9dito vale-alimenta\xE7\xE3o"
};

// worker/monthlyIncome.ts
var localDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
function incomeDate(timestamp = Date.now()) {
  const parts = Object.fromEntries(localDate.formatToParts(new Date(timestamp)).map((part) => [part.type, part.value]));
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const nextMonth = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7);
  return { month: `${parts.year}-${parts.month}`, day, lastDay, nextMonth };
}
__name(incomeDate, "incomeDate");
function incomeSettings(db, userId) {
  return db.prepare("SELECT source, amount_cents / 100.0 AS amount, automatic, day FROM monthly_income_settings WHERE user_id = ?").bind(userId);
}
__name(incomeSettings, "incomeSettings");
function formatIncomeSettings(rows) {
  return rows.map((setting) => ({ ...setting, automatic: Boolean(setting.automatic) }));
}
__name(formatIncomeSettings, "formatIncomeSettings");
function storeIncomeSettings(db, userId, setting, cents, date) {
  const startMonth = date.day > Math.min(setting.day, date.lastDay) ? date.nextMonth : date.month;
  return db.prepare(`INSERT INTO monthly_income_settings (user_id, source, amount_cents, automatic, day, start_month)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, source) DO UPDATE SET amount_cents = excluded.amount_cents,
      automatic = excluded.automatic, day = excluded.day, start_month = excluded.start_month`).bind(userId, setting.source, cents, Number(setting.automatic), setting.day, startMonth);
}
__name(storeIncomeSettings, "storeIncomeSettings");
function postMonthlyIncome(db, date, userId) {
  return db.prepare(`WITH eligible AS (
    SELECT user_id, source, amount_cents, min(day, ?) AS due_day,
      CASE source WHEN 'cash' THEN ? ELSE ? END AS description
    FROM monthly_income_settings
    WHERE automatic = 1 AND start_month <= ? ${userId ? "AND user_id = ?" : ""}
  )
  INSERT INTO monthly_income_credits (user_id, source, month, amount_cents, description, credit_date)
  SELECT eligible.user_id, eligible.source, ?, eligible.amount_cents, eligible.description,
    ? || '-' || printf('%02d', eligible.due_day)
  FROM eligible
  WHERE eligible.due_day <= ? AND NOT EXISTS (
    SELECT 1 FROM transactions
    WHERE user_id = eligible.user_id AND source = eligible.source AND kind = 'income'
      AND description = eligible.description COLLATE NOCASE AND date BETWEEN ? AND ?
  )
  ON CONFLICT (user_id, source, month) DO NOTHING`).bind(
    date.lastDay,
    monthlyIncomeDescriptions.cash,
    monthlyIncomeDescriptions.meal_allowance,
    date.month,
    ...userId ? [userId] : [],
    date.month,
    date.month,
    date.day,
    `${date.month}-01`,
    `${date.month}-31`
  );
}
__name(postMonthlyIncome, "postMonthlyIncome");

// src/data/fixedCosts.ts
var fixedCostNameLimit = 96;
var maxInstallments = 360;

// worker/fixedCosts.ts
var postedCount = "(SELECT COUNT(*) FROM fixed_cost_entries WHERE fixed_cost_id = f.id)";
function fixedCostsQuery(db, userId) {
  return db.prepare(`SELECT f.id, f.description, f.category, f.source, f.amount_cents / 100.0 AS amount,
    f.automatic, f.day, f.installments, f.previously_paid AS previouslyPaid,
    (SELECT group_concat(month) FROM fixed_cost_entries WHERE fixed_cost_id = f.id) AS posted_months
    FROM fixed_costs f WHERE f.user_id = ? ORDER BY f.description COLLATE NOCASE, f.id`).bind(userId);
}
__name(fixedCostsQuery, "fixedCostsQuery");
function formatFixedCosts(rows) {
  return rows.map(({ posted_months, ...cost }) => ({
    ...cost,
    automatic: Boolean(cost.automatic),
    months: typeof posted_months === "string" ? posted_months.split(",") : []
  }));
}
__name(formatFixedCosts, "formatFixedCosts");
function recordFixedCosts(db, where, conditions, month, dateSql, dates, override = {}) {
  return db.prepare(`WITH ready AS (
    SELECT f.*, ${postedCount} AS posted FROM fixed_costs f WHERE ${where}
  )
  INSERT INTO fixed_cost_entries (fixed_cost_id, month, user_id, description, category, amount_cents, payment_date, source)
  SELECT id, ?, user_id, description || CASE WHEN installments IS NULL THEN ''
    ELSE ' \xB7 Parcela ' || (previously_paid + posted + 1) || '/' || installments END,
    category, COALESCE(?, amount_cents), ${dateSql}, COALESCE(?, source)
  FROM ready
  WHERE installments IS NULL OR previously_paid + posted < installments
  ON CONFLICT (fixed_cost_id, month) DO NOTHING`).bind(...conditions, month, override.amountCents ?? null, ...dates, override.source ?? null);
}
__name(recordFixedCosts, "recordFixedCosts");
function postFixedCosts(db, date, userId) {
  return recordFixedCosts(
    db,
    `f.automatic = 1 AND f.start_month <= ? AND min(f.day, ?) <= ? ${userId ? "AND f.user_id = ?" : ""}`,
    [date.month, date.lastDay, date.day, ...userId ? [userId] : []],
    date.month,
    "? || '-' || printf('%02d', min(day, ?))",
    [date.month, date.lastDay]
  );
}
__name(postFixedCosts, "postFixedCosts");
async function changeFixedCost(request, db, userId, transactionQuery) {
  const path = new URL(request.url).pathname;
  const match = /^\/api\/fixed-costs(?:\/([1-9]\d*))?(\/entries)?$/.exec(path);
  if (!match) throw new HttpError(404, "Rota inexistente.");
  const id = match[1] ? Number(match[1]) : null;
  if (id !== null && !Number.isSafeInteger(id)) throw new HttpError(404, "Gasto fixo n\xE3o encontrado.");
  const method = request.method;
  const date = incomeDate();
  let change;
  if (match[2] && id !== null && method === "POST") {
    const body = await readBody(request);
    const paymentDate = dateField(body.date);
    const source = body.source === void 0 ? void 0 : walletField(body.source);
    const amountCents = body.amount === void 0 ? void 0 : centsField(body.amount, 1);
    change = recordFixedCosts(db, "f.id = ? AND f.user_id = ?", [id, userId], paymentDate.slice(0, 7), "?", [paymentDate], { source, amountCents });
  } else if (!match[2] && id !== null && method === "DELETE") {
    change = db.prepare("DELETE FROM fixed_costs WHERE id = ? AND user_id = ?").bind(id, userId);
  } else if (!match[2] && (method === "POST" && id === null || method === "PUT" && id !== null)) {
    const body = await readBody(request);
    const description = textField(body.description, "a descri\xE7\xE3o", fixedCostNameLimit);
    const category = optionalTextField(body.category, "uma categoria", categoryPathLimit);
    const wallet = body.source === void 0 ? null : walletField(body.source);
    const cents = centsField(body.amount, 1);
    const { automatic, day, installments, previouslyPaid } = body;
    if (typeof automatic !== "boolean") throw new HttpError(400, "Selecione o modo de lan\xE7amento.");
    if (typeof day !== "number" || !Number.isInteger(day) || day < 1 || day > 31) throw new HttpError(400, "Informe um dia de 1 a 31.");
    if (installments !== null && (typeof installments !== "number" || !Number.isInteger(installments) || installments < 2 || installments > maxInstallments)) {
      throw new HttpError(400, `Informe de 2 a ${maxInstallments} parcelas.`);
    }
    if (typeof previouslyPaid !== "number" || !Number.isInteger(previouslyPaid) || previouslyPaid < 0 || previouslyPaid > (installments ?? 0)) {
      throw new HttpError(400, "Revise a quantidade de parcelas j\xE1 pagas.");
    }
    const startMonth = date.day > Math.min(day, date.lastDay) ? date.nextMonth : date.month;
    const values = [description, category, cents, Number(automatic), day, startMonth, installments, previouslyPaid];
    change = id === null ? db.prepare(`INSERT INTO fixed_costs (user_id, description, category, amount_cents, automatic, day, start_month, installments, previously_paid, source)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(userId, ...values, wallet ?? "cash") : db.prepare(`UPDATE fixed_costs AS f SET description = ?, category = ?, amount_cents = ?, automatic = ?, day = ?,
        start_month = ?, installments = ?, previously_paid = ?, source = COALESCE(?, source) WHERE id = ? AND user_id = ?
        AND (? IS NULL OR ? + ${postedCount} <= ?)`).bind(...values, wallet, id, userId, installments, previouslyPaid, installments);
  } else {
    throw new HttpError(404, "Rota inexistente.");
  }
  const [changed, , fixedCosts, transactions] = await db.batch([
    change,
    postFixedCosts(db, date, userId),
    fixedCostsQuery(db, userId),
    transactionQuery
  ]);
  if (!changed.meta.changes) {
    if (!fixedCosts.results.some((cost) => cost.id === id)) throw new HttpError(404, "Gasto fixo n\xE3o encontrado.");
    if (match[2]) throw new HttpError(409, "Este gasto j\xE1 foi lan\xE7ado no m\xEAs ou teve todas as parcelas conclu\xEDdas.");
    throw new HttpError(409, "O total de parcelas deve incluir as que j\xE1 foram pagas e lan\xE7adas.");
  }
  return { fixedCosts: formatFixedCosts(fixedCosts.results), transactions: transactions.results };
}
__name(changeFixedCost, "changeFixedCost");

// worker/transactions.ts
var transactionFields = `id, kind, description, category, date, amount_cents / 100.0 AS amount,
  fixed, favorite, source, investment_contribution_id AS investmentContributionId`;
function transaction(row) {
  return { ...row, fixed: Boolean(row.fixed), favorite: Boolean(row.favorite) };
}
__name(transaction, "transaction");

// worker/investments.ts
var investmentFields = "id, name, invested_cents / 100.0 AS invested, current_cents / 100.0 AS current";
function investmentContributionsQuery(db, userId, investmentId) {
  return db.prepare(`SELECT c.id, c.investment_id AS investmentId, c.date, c.amount_cents / 100.0 AS amount
    FROM investment_contributions c JOIN investments i ON i.id = c.investment_id
    WHERE i.user_id = ? ${investmentId === void 0 ? "" : "AND i.id = ?"}
    ORDER BY c.date DESC, c.id DESC`).bind(userId, ...investmentId === void 0 ? [] : [investmentId]);
}
__name(investmentContributionsQuery, "investmentContributionsQuery");
async function addInvestmentContribution(request, db, userId, id) {
  if (!Number.isSafeInteger(id)) throw new HttpError(404, "Investimento n\xE3o encontrado.");
  const body = await readBody(request);
  const { requestKey } = body;
  if (typeof requestKey !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestKey)) {
    throw new HttpError(400, "Identificador de aporte inv\xE1lido.");
  }
  const amount = centsField(body.amount, 1);
  const date = dateField(body.date);
  const [added, investments, contributions, recorded, movements] = await db.batch([
    db.prepare(`INSERT INTO investment_contributions (investment_id, request_key, amount_cents, date)
      SELECT id, ?, ?, ? FROM investments WHERE id = ? AND user_id = ?
      AND invested_cents <= 99999999999 - ? AND current_cents <= 99999999999 - ?
      ON CONFLICT (investment_id, request_key) DO NOTHING`).bind(requestKey, amount, date, id, userId, amount, amount),
    db.prepare(`SELECT ${investmentFields} FROM investments WHERE id = ? AND user_id = ?`).bind(id, userId),
    investmentContributionsQuery(db, userId, id),
    db.prepare(`SELECT c.amount_cents, c.date FROM investment_contributions c
      JOIN investments i ON i.id = c.investment_id WHERE i.id = ? AND i.user_id = ? AND c.request_key = ?`).bind(id, userId, requestKey),
    db.prepare(`SELECT ${transactionFields} FROM transactions WHERE user_id = ? AND investment_contribution_id = (
      SELECT id FROM investment_contributions WHERE investment_id = ? AND request_key = ?
    )`).bind(userId, id, requestKey)
  ]);
  const investment = investments.results[0];
  if (!investment) throw new HttpError(404, "Investimento n\xE3o encontrado.");
  const entry = recorded.results[0];
  if (!entry) throw new HttpError(400, "O aporte ultrapassa o valor m\xE1ximo deste investimento.");
  if (entry.amount_cents !== amount || entry.date !== date) throw new HttpError(409, "Este aporte j\xE1 foi registrado.");
  const movement = movements.results[0];
  return json({
    investment,
    contributions: contributions.results,
    transaction: movement ? transaction(movement) : null
  }, added.meta.changes ? 201 : 200);
}
__name(addInvestmentContribution, "addInvestmentContribution");

// worker/finance.ts
var goalFields = "id, name, deadline, saved_cents / 100.0 AS saved, target_cents / 100.0 AS target";
var listTransactions = `SELECT ${transactionFields} FROM transactions WHERE user_id = ? ORDER BY date DESC, id DESC`;
var listCategories = 'SELECT group_name AS "group", subgroup_name AS subgroup FROM transaction_categories WHERE user_id = ?';
var catalogItem = "user_id = ? AND group_name = ? AND subgroup_name = ?";
var transactionGroup = "trim(CASE WHEN instr(category, '\u203A') > 0 THEN substr(category, 1, instr(category, '\u203A') - 1) ELSE category END)";
var transactionSubgroup = "CASE WHEN instr(category, '\u203A') > 0 THEN trim(substr(category, instr(category, '\u203A') + 1)) ELSE '' END";
async function transactionChangeError(db, userId, id) {
  const movement = await db.prepare(
    "SELECT id FROM transactions WHERE id = ? AND user_id = ? AND investment_contribution_id IS NOT NULL"
  ).bind(id, userId).first();
  if (movement) throw new HttpError(409, "Esta movimenta\xE7\xE3o foi gerada por um aporte de investimento.");
  throw new HttpError(404, "Registro n\xE3o encontrado.");
}
__name(transactionChangeError, "transactionChangeError");
function categoryField(value, label) {
  const name = textField(value, label, categoryNameLimit);
  if (name.includes("\u203A")) throw new HttpError(400, "Use nomes sem o separador \u203A.");
  return name;
}
__name(categoryField, "categoryField");
function categoryTransactions(userId, { group, subgroup }) {
  return {
    where: `user_id = ? AND ${transactionGroup} = ? COLLATE NOCASE${subgroup ? ` AND (${transactionSubgroup}) = ? COLLATE NOCASE` : ""}`,
    params: subgroup ? [userId, group, subgroup] : [userId, group]
  };
}
__name(categoryTransactions, "categoryTransactions");
function rememberCategory(db, userId, category, source) {
  const { where, params } = categoryTransactions(userId, category);
  return db.prepare(`INSERT INTO transaction_categories (user_id, group_name, subgroup_name)
    SELECT ?, ?, ? WHERE (EXISTS (SELECT 1 FROM transactions WHERE ${where}) OR EXISTS (SELECT 1 FROM fixed_costs WHERE ${where}))
    ${source ? `AND EXISTS (SELECT 1 FROM transaction_categories WHERE ${catalogItem})` : ""}
    ON CONFLICT DO NOTHING`).bind(userId, category.group, category.subgroup, ...params, ...params, ...source ? [userId, source.group, source.subgroup] : []);
}
__name(rememberCategory, "rememberCategory");
async function manageCategory(request, db, userId) {
  const body = await readBody(request);
  const group = textField(body.group, "o grupo", categoryPathLimit);
  const subgroup = body.subgroup === "" ? "" : textField(body.subgroup, "o subgrupo", categoryPathLimit);
  const source = { group, subgroup };
  const { where, params } = categoryTransactions(userId, source);
  if (request.method === "DELETE") {
    const linked = `EXISTS (SELECT 1 FROM transactions WHERE ${where}) OR EXISTS (SELECT 1 FROM fixed_costs WHERE ${where})
      OR (? = '' AND EXISTS (
        SELECT 1 FROM transaction_categories WHERE user_id = ? AND group_name = ? AND subgroup_name <> ''
      ))`;
    const linkedParams = [...params, ...params, subgroup, userId, group];
    const [deleted, links, categories] = await db.batch([
      db.prepare(`DELETE FROM transaction_categories WHERE ${catalogItem} AND NOT (${linked})`).bind(userId, group, subgroup, ...linkedParams),
      db.prepare(`SELECT (${linked}) AS linked`).bind(...linkedParams),
      db.prepare(listCategories).bind(userId)
    ]);
    if (links.results[0]?.linked) throw new HttpError(409, "Remova os v\xEDnculos com lan\xE7amentos, gastos fixos e subgrupos antes de excluir.");
    if (!deleted.meta.changes) throw new HttpError(404, "Categoria n\xE3o encontrada.");
    return json({ categories: categories.results, transactions: [] });
  }
  const name = categoryField(body.name, "o novo nome");
  const target = subgroup ? { group, subgroup: name } : { group: name, subgroup: "" };
  const catalogWhere = subgroup ? catalogItem : "user_id = ? AND group_name = ?";
  const catalogParams = subgroup ? [userId, group, subgroup] : [userId, group];
  const newPath = subgroup ? `${transactionGroup} || ' \u203A ' || ?` : `? || CASE WHEN (${transactionSubgroup}) = '' THEN '' ELSE ' \u203A ' || (${transactionSubgroup}) END`;
  try {
    const [, , renamed, transactions, fixedCosts, categories] = await db.batch([
      rememberCategory(db, userId, source),
      rememberCategory(db, userId, target, source),
      db.prepare(`UPDATE transaction_categories SET ${subgroup ? "subgroup_name" : "group_name"} = ? WHERE ${catalogWhere}`).bind(name, ...catalogParams),
      db.prepare(`UPDATE transactions SET category = ${newPath} WHERE ${where} RETURNING id, category`).bind(name, ...params),
      db.prepare(`UPDATE fixed_costs SET category = ${newPath} WHERE ${where} RETURNING id, category`).bind(name, ...params),
      db.prepare(listCategories).bind(userId)
    ]);
    if (!renamed.meta.changes) throw new HttpError(404, "Categoria n\xE3o encontrada.");
    return json({ categories: categories.results, transactions: transactions.results, fixedCosts: fixedCosts.results });
  } catch (error) {
    if (String(error).includes("UNIQUE constraint failed")) throw new HttpError(409, "J\xE1 existe uma categoria com esse nome.");
    throw error;
  }
}
__name(manageCategory, "manageCategory");
async function finance(request, url, db, userId) {
  if (request.method === "GET" && url.pathname === "/api/finance") {
    const date = incomeDate();
    const [, , transactions, goals, categories, settings, fixedCosts, investments, contributions] = await db.batch([
      postMonthlyIncome(db, date, userId),
      postFixedCosts(db, date, userId),
      db.prepare(listTransactions).bind(userId),
      db.prepare(`SELECT ${goalFields} FROM goals WHERE user_id = ? ORDER BY deadline, id`).bind(userId),
      db.prepare(listCategories).bind(userId),
      incomeSettings(db, userId),
      fixedCostsQuery(db, userId),
      db.prepare(`SELECT ${investmentFields} FROM investments WHERE user_id = ? ORDER BY name COLLATE NOCASE, id`).bind(userId),
      investmentContributionsQuery(db, userId)
    ]);
    return json({
      transactions: transactions.results.map(transaction),
      goals: goals.results,
      categories: categories.results,
      monthlyIncome: formatIncomeSettings(settings.results),
      fixedCosts: formatFixedCosts(fixedCosts.results),
      investments: investments.results,
      investmentContributions: contributions.results
    });
  }
  if (url.pathname.startsWith("/api/fixed-costs")) {
    const result = await changeFixedCost(request, db, userId, db.prepare(listTransactions).bind(userId));
    return json(
      { fixedCosts: result.fixedCosts, transactions: result.transactions.map(transaction) },
      request.method === "POST" ? 201 : 200
    );
  }
  const contributionRoute = /^\/api\/investments\/([1-9]\d*)\/contributions$/.exec(url.pathname);
  if (contributionRoute && request.method === "POST") {
    return addInvestmentContribution(request, db, userId, Number(contributionRoute[1]));
  }
  if (request.method === "PUT" && url.pathname === "/api/monthly-income") {
    const body2 = await readBody(request);
    const cents = centsField(body2.amount, 0);
    const { source, automatic, day } = body2;
    if (source !== "cash" && source !== "meal_allowance") throw new HttpError(400, "Selecione sal\xE1rio ou vale-alimenta\xE7\xE3o.");
    if (typeof day !== "number" || !Number.isInteger(day) || day < 1 || day > 31) throw new HttpError(400, "Informe um dia de 1 a 31.");
    if (typeof automatic !== "boolean" || automatic && cents === 0) throw new HttpError(400, "Informe um valor positivo para ativar o cr\xE9dito autom\xE1tico.");
    const date = incomeDate();
    const [, , transactions, settings] = await db.batch([
      storeIncomeSettings(db, userId, { source, amount: cents / 100, automatic, day }, cents, date),
      postMonthlyIncome(db, date, userId),
      db.prepare(listTransactions).bind(userId),
      incomeSettings(db, userId)
    ]);
    return json({ transactions: transactions.results.map(transaction), monthlyIncome: formatIncomeSettings(settings.results) });
  }
  if (url.pathname === "/api/categories" && (request.method === "PUT" || request.method === "DELETE")) {
    return manageCategory(request, db, userId);
  }
  if (request.method === "POST" && url.pathname === "/api/categories") {
    const body2 = await readBody(request);
    const group = categoryField(body2.group, "o nome do grupo");
    const subgroup = body2.subgroup === "" ? "" : categoryField(body2.subgroup, "o nome do subgrupo");
    const insert = db.prepare("INSERT INTO transaction_categories (user_id, group_name, subgroup_name) VALUES (?, ?, ?) ON CONFLICT DO NOTHING");
    const operations = [insert.bind(userId, group, "")];
    if (subgroup) operations.push(insert.bind(userId, group, subgroup));
    const results = await db.batch(operations);
    if (!results.at(-1)?.meta.changes) throw new HttpError(409, subgroup ? "Este subgrupo j\xE1 existe." : "Este grupo j\xE1 existe.");
    return json({ group, subgroup }, 201);
  }
  const match = /^\/api\/(transactions|goals|investments)(?:\/([1-9]\d*))?(\/favorite)?$/.exec(url.pathname);
  if (!match) throw new HttpError(404, "Rota inexistente.");
  const [, table, itemId, favoriteRoute] = match;
  const id = itemId ? Number(itemId) : null;
  if (id !== null && !Number.isSafeInteger(id)) throw new HttpError(404, "Registro n\xE3o encontrado.");
  const isTransaction = table === "transactions";
  const fields = isTransaction ? transactionFields : table === "investments" ? investmentFields : goalFields;
  const editable = isTransaction ? " AND investment_contribution_id IS NULL" : "";
  if (favoriteRoute) {
    if (!isTransaction || id === null || request.method !== "PATCH") throw new HttpError(404, "Rota inexistente.");
    const { favorite } = await readBody(request);
    if (typeof favorite !== "boolean") throw new HttpError(400, "Informe se deseja favoritar a transa\xE7\xE3o.");
    const row2 = await db.prepare(`UPDATE transactions SET favorite = ? WHERE id = ? AND user_id = ? RETURNING ${transactionFields}`).bind(Number(favorite), id, userId).first();
    if (!row2) throw new HttpError(404, "Registro n\xE3o encontrado.");
    return json(transaction(row2));
  }
  if (request.method === "DELETE" && id !== null) {
    const result = await db.prepare(`DELETE FROM ${table} WHERE id = ? AND user_id = ?${editable}`).bind(id, userId).run();
    if (!result.meta.changes) {
      if (isTransaction) return transactionChangeError(db, userId, id);
      throw new HttpError(404, "Registro n\xE3o encontrado.");
    }
    return json({ deleted: true });
  }
  if (!(request.method === "POST" && id === null) && !(request.method === "PUT" && id !== null)) {
    throw new HttpError(404, "Rota inexistente.");
  }
  const body = await readBody(request);
  let columns;
  let values;
  if (isTransaction) {
    if (body.kind !== "income" && body.kind !== "expense") throw new HttpError(400, "Selecione entrada ou sa\xEDda.");
    if (typeof body.fixed !== "boolean") throw new HttpError(400, "Informe se a despesa \xE9 fixa.");
    columns = "kind,description,date,amount_cents,fixed";
    values = [
      body.kind,
      textField(body.description, "uma descri\xE7\xE3o", 120),
      dateField(body.date),
      centsField(body.amount, 1),
      Number(body.kind === "expense" && body.fixed)
    ];
    if (id === null || body.category !== void 0) {
      columns += ",category";
      values.push(optionalTextField(body.category, "uma categoria", categoryPathLimit));
    }
    if (body.source !== void 0) {
      columns += ",source";
      values.push(walletField(body.source));
    }
  } else if (table === "investments") {
    columns = "name,invested_cents,current_cents";
    values = [textField(body.name, "um nome", 100), centsField(body.invested, 1), centsField(body.current, 0)];
  } else {
    columns = "name,deadline,saved_cents,target_cents";
    values = [
      textField(body.name, "um nome", 100),
      dateField(body.deadline),
      centsField(body.saved, 0),
      centsField(body.target, 1)
    ];
  }
  const row = id === null ? await db.prepare(`INSERT INTO ${table} (user_id,${columns}) VALUES (?,${values.map(() => "?").join(",")}) RETURNING ${fields}`).bind(userId, ...values).first() : await db.prepare(`UPDATE ${table} SET ${columns.split(",").map((column) => `${column} = ?`).join(",")} WHERE id = ? AND user_id = ?${editable} RETURNING ${fields}`).bind(...values, id, userId).first();
  if (!row) {
    if (isTransaction && id !== null) return transactionChangeError(db, userId, id);
    throw new HttpError(404, "Registro n\xE3o encontrado.");
  }
  return json(isTransaction ? transaction(row) : row, id === null ? 201 : 200);
}
__name(finance, "finance");

// worker/index.ts
var index_default = {
  async scheduled(controller, env) {
    const date = incomeDate(controller.scheduledTime);
    await env.DB.batch([postMonthlyIncome(env.DB, date), postFixedCosts(env.DB, date)]);
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      const isApi = url.pathname === "/api" || url.pathname.startsWith("/api/");
      if (url.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
        if (isApi) throw new HttpError(400, "Acesse o aplicativo por HTTPS.");
        url.protocol = "https:";
        return Response.redirect(url.toString(), 308);
      }
      if (!isApi) return await env.ASSETS.fetch(request);
      if (request.method !== "GET" && request.headers.get("Origin") !== url.origin) {
        throw new HttpError(403, "A solicita\xE7\xE3o precisa ser enviada pelo Gestor Financeiro.");
      }
      if (url.pathname.startsWith("/api/auth/")) return await auth(request, url, env, ctx);
      const user = await getUser(request, url, env.DB);
      if (!user) throw new HttpError(401, "Entre na sua conta para continuar.");
      return await finance(request, url, env.DB, user.id);
    } catch (error) {
      if (error instanceof HttpError) {
        const headers = error.retryAfter === void 0 ? void 0 : { "Retry-After": String(error.retryAfter) };
        return json({ error: error.message }, error.status, headers);
      }
      console.error("Falha ao processar a API do Gestor Financeiro", error);
      return json({ error: "Servi\xE7o temporariamente indispon\xEDvel. Tente novamente." }, 500);
    }
  }
};
export {
  index_default as default
};
//# sourceMappingURL=index.js.map