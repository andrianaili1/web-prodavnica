import { Router } from 'express';
import { getPool } from '../db.js';
import {
  clearSession,
  hashPassword,
  httpError,
  issueSession,
  publicUser,
  requireAuth,
  revokeRefresh,
  rotateRefresh,
  verifyPassword,
} from '../auth.js';

const router = Router();

function validateRegister(body) {
  const name = String(body.name || '').trim();
  const username = String(body.username || '').trim().toLowerCase();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (name.length < 2) throw httpError(400, 'Внесете име и презиме.');
  if (!/^[a-z0-9._]{3,30}$/.test(username)) {
    throw httpError(400, 'Корисничкото име треба да има 3–30 мали букви, бројки, точка или долна црта.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Е-поштата не е валидна.');
  if (password.length < 8) throw httpError(400, 'Лозинката треба да има најмалку 8 знаци.');
  if (Buffer.byteLength(password) > 72) throw httpError(400, 'Лозинката е предолга.');
  return { name, username, email, password };
}

router.post('/register', async (req, res, next) => {
  try {
    const { name, username, email, password } = validateRegister(req.body);
    const passwordHash = await hashPassword(password);
    try {
      const result = await getPool().query(
        `INSERT INTO users (name, username, email, password_hash)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [name, username, email, passwordHash],
      );
      const user = result.rows[0];
      await issueSession(res, user);
      res.status(201).json({ user: publicUser(user) });
    } catch (error) {
      if (error.code === '23505') throw httpError(409, 'Корисничкото име или е-поштата се веќе зафатени.');
      throw error;
    }
  } catch (error) {
    next(error);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const login = String(req.body.login || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!login || !password) throw httpError(400, 'Внесете корисничко име и лозинка.');
    const result = await getPool().query(
      `SELECT * FROM users WHERE username = $1 OR email = $1`,
      [login],
    );
    const user = result.rows[0];
    const valid = user ? await verifyPassword(password, user.password_hash) : false;
    if (!user || !valid) throw httpError(401, 'Погрешно корисничко име или лозинка.');
    if (user.status !== 'active') throw httpError(403, 'Профилот е блокиран.');
    await issueSession(res, user);
    res.json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

router.post('/refresh', async (req, res, next) => {
  try {
    const user = await rotateRefresh(res, req.cookies.refresh_token);
    res.json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    await revokeRefresh(req.cookies.refresh_token);
    clearSession(res);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const result = await getPool().query(`SELECT * FROM users WHERE id = $1`, [req.user.id]);
    const user = result.rows[0];
    if (!user) throw httpError(401, 'Корисникот не постои.');
    res.json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

export default router;
