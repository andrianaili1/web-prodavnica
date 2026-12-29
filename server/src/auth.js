import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getPool } from './db.js';

const ACCESS_MS = 15 * 60 * 1000;
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;

export function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function cookieBase() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  };
}

export function publicUser(row) {
  return {
    id: row.id,
    name: row.name,
    username: row.username,
    email: row.email,
    role: row.role,
    status: row.status,
  };
}

export async function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

function signAccess(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, name: user.name },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: '15m', algorithm: 'HS256' },
  );
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function issueSession(res, user) {
  const access = signAccess(user);
  const refresh = crypto.randomBytes(48).toString('hex');
  const expires = new Date(Date.now() + REFRESH_MS);
  await getPool().query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [user.id, hashToken(refresh), expires],
  );
  res.cookie('access_token', access, { ...cookieBase(), maxAge: ACCESS_MS, path: '/' });
  res.cookie('refresh_token', refresh, { ...cookieBase(), maxAge: REFRESH_MS, path: '/api/auth' });
}

export function clearSession(res) {
  res.clearCookie('access_token', { path: '/' });
  res.clearCookie('refresh_token', { path: '/api/auth' });
}

export async function rotateRefresh(res, rawToken) {
  if (!rawToken) throw httpError(401, 'Сесијата истече. Најавете се повторно.');
  const tokenHash = hashToken(rawToken);
  const found = await getPool().query(
    `UPDATE refresh_tokens SET revoked = true
     WHERE token_hash = $1 AND revoked = false AND expires_at > now()
     RETURNING user_id`,
    [tokenHash],
  );
  const row = found.rows[0];
  if (!row) throw httpError(401, 'Сесијата истече. Најавете се повторно.');
  const userResult = await getPool().query(`SELECT * FROM users WHERE id = $1 AND status = 'active'`, [row.user_id]);
  const user = userResult.rows[0];
  if (!user) throw httpError(401, 'Корисникот не е активен.');
  await issueSession(res, user);
  return user;
}

export async function revokeRefresh(rawToken) {
  if (!rawToken) return;
  await getPool().query(
    `UPDATE refresh_tokens SET revoked = true WHERE token_hash = $1`,
    [hashToken(rawToken)],
  );
}

export async function requireAuth(req, res, next) {
  const token = req.cookies.access_token;
  if (!token) return next(httpError(401, 'Најавете се за да продолжите.'));
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
  } catch {
    return next(httpError(401, 'Сесијата истече. Најавете се повторно.'));
  }
  try {
    const result = await getPool().query(`SELECT id, role, name, status FROM users WHERE id = $1`, [payload.sub]);
    const user = result.rows[0];
    if (!user || user.status !== 'active') return next(httpError(401, 'Корисникот не е активен.'));
    req.user = { id: user.id, role: user.role, name: user.name };
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireAdmin(req, res, next) {
  requireAuth(req, res, (error) => {
    if (error) return next(error);
    if (req.user.role !== 'admin') return next(httpError(403, 'Немате администраторски пристап.'));
    return next();
  });
}
