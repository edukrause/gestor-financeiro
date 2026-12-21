CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  recovery_hash TEXT NOT NULL,
  auth_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  auth_version INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions(user_id);
CREATE INDEX sessions_expiration_idx ON sessions(expires_at);
CREATE TABLE transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('income', 'expense')),
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  date TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  fixed INTEGER NOT NULL CHECK (fixed IN (0, 1)),
  favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1))
, source TEXT NOT NULL DEFAULT 'cash' CHECK (source IN ('cash', 'meal_allowance')), investment_contribution_id INTEGER);
CREATE INDEX transactions_user_date_idx ON transactions(user_id, date DESC, id DESC);
CREATE TABLE goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  deadline TEXT NOT NULL,
  saved_cents INTEGER NOT NULL CHECK (saved_cents >= 0),
  target_cents INTEGER NOT NULL CHECK (target_cents > 0)
);
CREATE INDEX goals_user_idx ON goals(user_id, deadline, id);
CREATE TABLE password_attempts (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
CREATE TABLE transaction_categories (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_name TEXT NOT NULL COLLATE NOCASE,
  subgroup_name TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  PRIMARY KEY (user_id, group_name, subgroup_name)
) WITHOUT ROWID;
CREATE TABLE monthly_income_settings (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('cash', 'meal_allowance')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents BETWEEN 0 AND 99999999999),
  automatic INTEGER NOT NULL CHECK (automatic IN (0, 1) AND (automatic = 0 OR amount_cents > 0)),
  day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
  start_month TEXT NOT NULL,
  PRIMARY KEY (user_id, source)
) WITHOUT ROWID;
CREATE TABLE monthly_income_credits (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  month TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  description TEXT NOT NULL,
  credit_date TEXT NOT NULL,
  PRIMARY KEY (user_id, source, month)
) WITHOUT ROWID;
CREATE TRIGGER post_monthly_income AFTER INSERT ON monthly_income_credits
BEGIN
  INSERT INTO transactions (user_id, kind, description, category, date, amount_cents, fixed, source)
  VALUES (NEW.user_id, 'income', NEW.description, '', NEW.credit_date, NEW.amount_cents, 0, NEW.source);
END;
CREATE TABLE fixed_costs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents BETWEEN 1 AND 99999999999),
  automatic INTEGER NOT NULL CHECK (automatic IN (0, 1)),
  day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
  start_month TEXT NOT NULL,
  installments INTEGER CHECK (installments BETWEEN 2 AND 360),
  previously_paid INTEGER NOT NULL CHECK (
    previously_paid >= 0 AND (
      (installments IS NULL AND previously_paid = 0) OR previously_paid <= installments
    )
  )
, source TEXT NOT NULL DEFAULT 'cash' CHECK (source IN ('cash', 'meal_allowance')));
CREATE INDEX fixed_costs_user_idx ON fixed_costs(user_id);
CREATE TABLE fixed_cost_entries (
  fixed_cost_id INTEGER NOT NULL REFERENCES fixed_costs(id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  payment_date TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'cash' CHECK (source IN ('cash', 'meal_allowance')),
  PRIMARY KEY (fixed_cost_id, month)
) WITHOUT ROWID;
CREATE TABLE investments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  invested_cents INTEGER NOT NULL CHECK (invested_cents BETWEEN 1 AND 99999999999),
  current_cents INTEGER NOT NULL CHECK (current_cents BETWEEN 0 AND 99999999999)
);
CREATE INDEX investments_user_idx ON investments(user_id);
CREATE TRIGGER post_fixed_cost AFTER INSERT ON fixed_cost_entries
BEGIN
  INSERT INTO transactions (user_id, kind, description, category, date, amount_cents, fixed, source)
  VALUES (NEW.user_id, 'expense', NEW.description, NEW.category, NEW.payment_date, NEW.amount_cents, 1, NEW.source);
END;
CREATE TABLE investment_contributions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  investment_id INTEGER NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
  request_key TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents BETWEEN 1 AND 99999999999),
  date TEXT NOT NULL,
  UNIQUE (investment_id, request_key)
);
CREATE INDEX investment_contributions_date_idx ON investment_contributions(investment_id, date, id);
CREATE UNIQUE INDEX transactions_investment_contribution_idx
ON transactions(investment_contribution_id) WHERE investment_contribution_id IS NOT NULL;
CREATE TRIGGER add_investment_contribution AFTER INSERT ON investment_contributions
BEGIN
  UPDATE investments
  SET invested_cents = invested_cents + NEW.amount_cents,
      current_cents = current_cents + NEW.amount_cents
  WHERE id = NEW.investment_id;

  INSERT INTO transactions (user_id, kind, description, category, date, amount_cents, fixed, source, investment_contribution_id)
  SELECT user_id, 'expense', 'Aporte em ' || name, 'Investimentos', NEW.date, NEW.amount_cents, 0, 'cash', NEW.id
  FROM investments WHERE id = NEW.investment_id;
END;

-- 2026-12-21: campo Origem dos lançamentos (usado pelo worker/wrapper.js)
ALTER TABLE transactions ADD COLUMN origin TEXT NOT NULL DEFAULT '';
