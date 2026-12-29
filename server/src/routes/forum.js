import { Router } from 'express';
import { getPool } from '../db.js';
import { httpError, requireAuth } from '../auth.js';

const router = Router();
const CATEGORIES = ['general', 'sizes', 'training', 'care', 'style'];

router.param('id', (req, res, next, id) => {
  if (!/^\d{1,9}$/.test(id)) return next(httpError(404, 'Темата не постои.'));
  return next();
});

router.get('/', async (req, res, next) => {
  try {
    const result = await getPool().query(
      `SELECT t.id, t.title, t.body, t.category, t.created_at, u.name AS author,
              COUNT(r.id)::int AS replies,
              COALESCE(MAX(r.created_at), t.created_at) AS last_activity
       FROM forum_topics t
       JOIN users u ON u.id = t.user_id
       LEFT JOIN forum_replies r ON r.topic_id = t.id
       GROUP BY t.id, u.name
       ORDER BY last_activity DESC, t.id DESC`,
    );
    res.json({ topics: result.rows });
  } catch (error) {
    next(error);
  }
});

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const title = String(req.body.title || '').trim();
    const body = String(req.body.body || '').trim();
    const category = CATEGORIES.includes(req.body.category) ? req.body.category : 'general';
    if (title.length < 4 || body.length < 8) throw httpError(400, 'Насловот и текстот се премногу кратки.');
    if (title.length > 120 || body.length > 3000) throw httpError(400, 'Насловот или текстот е предолг.');
    const inserted = await getPool().query(
      `INSERT INTO forum_topics (user_id, title, body, category)
       VALUES ($1, $2, $3, $4) RETURNING id, title, body, category, created_at`,
      [req.user.id, title, body, category],
    );
    res.status(201).json({ topic: { ...inserted.rows[0], author: req.user.name, replies: 0 } });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const topic = await getPool().query(
      `SELECT t.*, u.name AS author FROM forum_topics t JOIN users u ON u.id = t.user_id WHERE t.id = $1`,
      [req.params.id],
    );
    if (!topic.rows[0]) throw httpError(404, 'Темата не постои.');
    const replies = await getPool().query(
      `SELECT r.id, r.user_id, r.body, r.created_at, u.name AS author
       FROM forum_replies r JOIN users u ON u.id = r.user_id
       WHERE r.topic_id = $1 ORDER BY r.created_at, r.id`,
      [req.params.id],
    );
    res.json({ topic: topic.rows[0], replies: replies.rows });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/replies', requireAuth, async (req, res, next) => {
  try {
    const body = String(req.body.body || '').trim();
    if (body.length < 2) throw httpError(400, 'Одговорот е празен.');
    if (body.length > 2000) throw httpError(400, 'Одговорот е предолг.');
    const topic = await getPool().query(`SELECT id FROM forum_topics WHERE id = $1`, [req.params.id]);
    if (!topic.rows[0]) throw httpError(404, 'Темата не постои.');
    const inserted = await getPool().query(
      `INSERT INTO forum_replies (topic_id, user_id, body) VALUES ($1, $2, $3)
       RETURNING id, user_id, body, created_at`,
      [req.params.id, req.user.id, body],
    );
    res.status(201).json({ reply: { ...inserted.rows[0], author: req.user.name } });
  } catch (error) {
    next(error);
  }
});

export default router;
