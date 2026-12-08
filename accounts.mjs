import {createHash, randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {promisify} from 'node:util';

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const derive = promisify(scrypt);
const passwordOptions = {N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024};
const dummySalt = randomBytes(16);
const dummyHash = Buffer.alloc(64);
const lifetime = 8 * 60 * 60;
const hashToken = token => createHash('sha256').update(token).digest('hex');

export function runtimeDatabase(filename, directory = process.env.DIET_DATA_DIR ||
  fileURLToPath(new URL('./.runtime/', import.meta.url))) {
  mkdirSync(directory, {recursive:true, mode:0o700});
  const db = new DatabaseSync(join(directory, filename));
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  return db;
}

function credentials({username, password}) {
  const name = typeof username === 'string' ? username.trim().toLowerCase() : '';
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(name)) {
    throw new RequestError(400, '帳號請用 3 至 32 位英數、點、底線或連字號，開頭用英數。');
  }
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new RequestError(400, '密碼請輸入 12 至 128 個字元。');
  }
  return [name, password];
}

export function accountStore(kind, directory, {secureCookie = false} = {}) {
  const manager = kind === 'manager';
  const db = runtimeDatabase(manager ? 'managers.sqlite' : 'users.sqlite', directory);
  const cookieName = manager ? 'diet_manager_session' : 'diet_app_session';
  const cookiePath = manager ? '/admin/' : '/api/';
  db.exec(`
    CREATE TABLE IF NOT EXISTS account (
      username TEXT PRIMARY KEY, salt BLOB NOT NULL, password_hash BLOB NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS session (
      token_hash TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES account(username) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS session_expires ON session(expires);
  `);
  if (!manager) db.exec(`
    CREATE TABLE IF NOT EXISTS profile (
      username TEXT PRIMARY KEY REFERENCES account(username) ON DELETE CASCADE, value TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS meal (
      username TEXT REFERENCES account(username) ON DELETE CASCADE, id TEXT, value TEXT NOT NULL,
      PRIMARY KEY (username, id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS google_identity (
      subject TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE REFERENCES account(username) ON DELETE CASCADE,
      google_only INTEGER NOT NULL CHECK (google_only IN (0, 1))
    ) STRICT;
  `);
  let active = 0;
  let windowStart = Date.now();
  let attempts = 0;

  async function limitedPasswordWork(action) {
    if (Date.now() - windowStart >= 60000) {
      windowStart = Date.now();
      attempts = 0;
    }
    if (active >= 2 || attempts >= 12) throw new RequestError(429, '登入或註冊次數過多，請稍後再試。');
    attempts++;
    active++;
    try { return await action(); } finally { active--; }
  }

  function currentToken(req) {
    const prefix = cookieName + '=';
    const values = (req.headers.cookie || '').split(';').map(v => v.trim()).filter(v => v.startsWith(prefix));
    const token = values.length === 1 ? values[0].slice(prefix.length) : '';
    return /^[a-f0-9]{64}$/.test(token) ? hashToken(token) : null;
  }

  function cookie(res, token, age) {
    res.setHeader('Set-Cookie', `${cookieName}=${token}; Path=${cookiePath}; Max-Age=${age}; HttpOnly; SameSite=Strict${secureCookie ? '; Secure' : ''}`);
  }

  function end(req, res) {
    const token = currentToken(req);
    if (token) db.prepare('DELETE FROM session WHERE token_hash = ?').run(token);
    cookie(res, '', 0);
  }

  function begin(req, res, username) {
    const token = randomBytes(32).toString('hex');
    const now = Math.floor(Date.now() / 1000);
    const previous = currentToken(req);
    db.prepare('DELETE FROM session WHERE expires <= ? OR token_hash = ?').run(now, previous);
    db.prepare('INSERT INTO session VALUES (?, ?, ?)').run(hashToken(token), username, now + lifetime);
    cookie(res, token, lifetime);
    return {username};
  }

  async function create(input) {
    const [name, password] = credentials(input);
    return limitedPasswordWork(async () => {
      const salt = randomBytes(16);
      const hash = await derive(password, salt, 64, passwordOptions);
      const row = db.prepare('INSERT OR IGNORE INTO account VALUES (?, ?, ?)').run(name, salt, hash);
      if (!row.changes) throw new RequestError(409, '這個帳號已存在。');
      return name;
    });
  }

  async function login(req, res, input) {
    const [name, password] = credentials(input);
    return limitedPasswordWork(async () => {
      const row = db.prepare('SELECT salt, password_hash FROM account WHERE username = ?').get(name);
      const hash = await derive(password, row?.salt ?? dummySalt, 64, passwordOptions);
      if (!timingSafeEqual(hash, row?.password_hash ?? dummyHash) || !row) {
        throw new RequestError(401, '帳號或密碼錯誤。');
      }
      return begin(req, res, name);
    });
  }

  function sessionByToken(token) {
    return token ? db.prepare('SELECT username FROM session WHERE token_hash = ? AND expires > ?')
      .get(token, Math.floor(Date.now() / 1000)) ?? null : null;
  }

  function session(req) {
    return sessionByToken(currentToken(req));
  }

  function googleStatus(username) {
    const row = db.prepare('SELECT google_only FROM google_identity WHERE username = ?').get(username);
    return {googleLinked:!!row, googleOnly:row?.google_only === 1};
  }

  function googleAccount(subject, binding) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = db.prepare('SELECT username FROM google_identity WHERE subject = ?').get(subject);
      let username;
      if (binding) {
        username = binding.username;
        if (sessionByToken(binding.token)?.username !== username) {
          throw new RequestError(401, '登入已失效，請重新登入再綁定。');
        }
        if (existing?.username !== username) {
          if (existing || googleStatus(username).googleLinked) {
            throw new RequestError(409, '這個 Google 帳號或智能飲控帳號已綁定。');
          }
          db.prepare('INSERT INTO google_identity VALUES (?, ?, 0)').run(subject, username);
        }
      } else if (existing) {
        username = existing.username;
      } else {
        username = 'g-' + randomBytes(14).toString('hex');
        db.prepare('INSERT INTO account VALUES (?, ?, ?)').run(username, randomBytes(16), randomBytes(64));
        db.prepare('INSERT INTO google_identity VALUES (?, ?, 1)').run(subject, username);
      }
      db.exec('COMMIT');
      return username;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return {db, create, begin, login, end, session, currentToken, googleStatus, googleAccount};
}

export function requireLoopbackRequest(req) {
  if (!/^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress || '') ||
      !/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(req.headers.host || '')) {
    throw new RequestError(403, '帳號功能僅在此電腦的本機網址開放。');
  }
}

export function requireLocalAccountRequest(req) {
  requireLoopbackRequest(req);
  requireSameOriginRequest(req, 'http://' + req.headers.host);
}

export function requireSameOriginRequest(req, expectedOrigin, {requirePostOrigin = false} = {}) {
  const origin = req.headers.origin;
  const site = req.headers['sec-fetch-site'];
  if ((origin !== undefined && origin !== expectedOrigin) ||
      (requirePostOrigin && req.method === 'POST' && origin !== expectedOrigin) ||
      (site && site !== 'same-origin' && site !== 'none')) {
    throw new RequestError(403, '請從原本的登入頁操作。');
  }
}
