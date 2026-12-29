import { Router } from 'express';
import { getPool, withTransaction } from '../db.js';
import { httpError, requireAuth } from '../auth.js';
import { availableOf, lockVariant, ownReservation, releaseExpiredReservations } from '../inventory.js';

const router = Router();

const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL'];
function sizeRank(size) {
  const index = SIZE_ORDER.indexOf(size);
  return index === -1 ? 100 : index;
}

router.get('/promotion', async (req, res, next) => {
  try {
    res.json({ promotion: await activePromotion() });
  } catch (error) {
    next(error);
  }
});

async function activePromotion() {
  const result = await getPool().query(
    `SELECT id, title, discount_percentage, free_shipping, start_date, end_date
     FROM promotions
     WHERE active AND start_date <= CURRENT_DATE AND end_date >= CURRENT_DATE
     ORDER BY discount_percentage DESC
     LIMIT 1`,
  );
  return result.rows[0] || null;
}

router.get('/home', async (req, res, next) => {
  try {
    const [categories, products, reviews, promotion] = await Promise.all([
      getPool().query(`SELECT id, name, slug FROM categories ORDER BY id`),
      getPool().query(
        `SELECT p.id, p.name, p.price, p.image, c.name AS category_name, c.slug AS category_slug,
                COALESCE((SELECT ROUND(AVG(rating)::numeric, 1) FROM reviews r WHERE r.product_id = p.id), 0) AS rating,
                (SELECT COUNT(*)::int FROM reviews r WHERE r.product_id = p.id) AS review_count,
                COALESCE((SELECT SUM(stock - reserved) FROM product_variants v WHERE v.product_id = p.id), 0)::int AS available
         FROM products p
         JOIN categories c ON c.id = p.category_id
         WHERE p.active
         ORDER BY p.created_at DESC`,
      ),
      getPool().query(
        `SELECT r.id, r.rating, r.comment, r.created_at, u.name AS author, p.name AS product_name, p.id AS product_id
         FROM reviews r
         JOIN users u ON u.id = r.user_id
         JOIN products p ON p.id = r.product_id
         ORDER BY r.created_at DESC, r.id DESC
         LIMIT 4`,
      ),
      activePromotion(),
    ]);
    res.json({
      categories: categories.rows,
      products: products.rows,
      reviews: reviews.rows,
      promotion,
    });
  } catch (error) {
    next(error);
  }
});

router.get('/products', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const category = String(req.query.category || '').trim();
    const size = String(req.query.size || '').trim();
    const color = String(req.query.color || '').trim();
    const asNumber = (value) => {
      if (value === undefined || value === '') return null;
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    };
    const minPrice = asNumber(req.query.minPrice);
    const maxPrice = asNumber(req.query.maxPrice);
    const sort = String(req.query.sort || 'new');
    const sorts = new Map([
      ['new', 'p.created_at DESC, p.id DESC'],
      ['price_asc', 'p.price ASC, p.id'],
      ['price_desc', 'p.price DESC, p.id'],
      ['name', 'p.name ASC, p.id'],
    ]);
    const orderBy = sorts.get(sort) || sorts.get('new');

    const result = await getPool().query(
      `SELECT p.id, p.name, p.price, p.image, c.name AS category_name, c.slug AS category_slug,
              COALESCE((SELECT ROUND(AVG(rating)::numeric, 1) FROM reviews r WHERE r.product_id = p.id), 0) AS rating,
              (SELECT COUNT(*)::int FROM reviews r WHERE r.product_id = p.id) AS review_count,
              COALESCE((SELECT SUM(stock - reserved) FROM product_variants v WHERE v.product_id = p.id), 0)::int AS available
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.active
         AND ($7::boolean = false OR p.id IN (SELECT id FROM products WHERE active ORDER BY created_at DESC, id DESC LIMIT 6))
         AND ($1::text = '' OR c.slug = $1)
         AND ($2::text = '' OR p.name ILIKE '%' || $2 || '%' OR p.description ILIKE '%' || $2 || '%')
         AND ($3::numeric IS NULL OR p.price >= $3)
         AND ($4::numeric IS NULL OR p.price <= $4)
         AND (($5::text = '' AND $6::text = '') OR EXISTS (
           SELECT 1 FROM product_variants fv
           WHERE fv.product_id = p.id
             AND ($5 = '' OR fv.size = $5)
             AND ($6 = '' OR fv.color = $6)
             AND (fv.stock - fv.reserved) > 0
         ))
       ORDER BY ${orderBy}`,
      [category, q, minPrice, maxPrice, size, color, req.query.collection === 'new'],
    );
    const promotion = await activePromotion();
    res.json({ products: result.rows, promotion });
  } catch (error) {
    next(error);
  }
});

router.get('/filters', async (req, res, next) => {
  try {
    const [categories, sizes, colors, prices] = await Promise.all([
      getPool().query(`SELECT id, name, slug FROM categories ORDER BY id`),
      getPool().query(`SELECT DISTINCT size FROM product_variants`),
      getPool().query(`SELECT DISTINCT color FROM product_variants ORDER BY color`),
      getPool().query(`SELECT COALESCE(MIN(price), 0) AS min, COALESCE(MAX(price), 0) AS max FROM products WHERE active`),
    ]);
    res.json({
      categories: categories.rows,
      sizes: sizes.rows.map((row) => row.size).sort((a, b) => sizeRank(a) - sizeRank(b)),
      colors: colors.rows.map((row) => row.color),
      minPrice: Number(prices.rows[0].min),
      maxPrice: Number(prices.rows[0].max),
    });
  } catch (error) {
    next(error);
  }
});

router.get('/products/:id', async (req, res, next) => {
  try {
    const product = await getPool().query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p JOIN categories c ON c.id = p.category_id
       WHERE p.id = $1 AND p.active`,
      [req.params.id],
    );
    if (!product.rows[0]) throw httpError(404, 'Производот не постои.');
    const [images, variants, reviews, promotion] = await Promise.all([
      getPool().query(`SELECT id, url FROM product_images WHERE product_id = $1 ORDER BY sort_order, id`, [req.params.id]),
      getPool().query(
        `SELECT id, size, color, sku, stock, reserved, (stock - reserved) AS available
         FROM product_variants WHERE product_id = $1 ORDER BY color, size`,
        [req.params.id],
      ),
      getPool().query(
        `SELECT r.id, r.user_id, r.rating, r.comment, r.created_at, u.name AS author
         FROM reviews r JOIN users u ON u.id = r.user_id
         WHERE r.product_id = $1 ORDER BY r.created_at DESC`,
        [req.params.id],
      ),
      activePromotion(),
    ]);
    res.json({
      product: product.rows[0],
      images: images.rows,
      variants: variants.rows.sort((a, b) => a.color.localeCompare(b.color) || sizeRank(a.size) - sizeRank(b.size)),
      reviews: reviews.rows,
      promotion,
    });
  } catch (error) {
    next(error);
  }
});

async function hasReceivedProduct(userId, productId) {
  const result = await getPool().query(
    `SELECT 1 FROM orders o
     JOIN deliveries d ON d.order_id = o.id
     JOIN order_items i ON i.order_id = o.id
     WHERE o.user_id = $1 AND i.product_id = $2 AND d.status = 'delivered'
     LIMIT 1`,
    [userId, productId],
  );
  return Boolean(result.rows[0]);
}

router.get('/products/:id/reviews/eligibility', requireAuth, async (req, res, next) => {
  try {
    res.json({ canReview: await hasReceivedProduct(req.user.id, req.params.id) });
  } catch (error) {
    next(error);
  }
});

router.post('/products/:id/reviews', requireAuth, async (req, res, next) => {
  try {
    const rating = Number(req.body.rating);
    const comment = String(req.body.comment || '').trim();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw httpError(400, 'Оценката е од 1 до 5.');
    if (comment.length < 4) throw httpError(400, 'Коментарот е прекраток.');
    if (comment.length > 1000) throw httpError(400, 'Коментарот може да има најмногу 1000 знаци.');
    const product = await getPool().query(`SELECT id FROM products WHERE id = $1 AND active`, [req.params.id]);
    if (!product.rows[0]) throw httpError(404, 'Производот не постои.');
    if (!(await hasReceivedProduct(req.user.id, req.params.id))) {
      throw httpError(403, 'Оценка и коментар може да оставите откако ќе ви биде доставена нарачка со овој производ.');
    }
    const inserted = await getPool().query(
      `INSERT INTO reviews (user_id, product_id, rating, comment)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, product_id)
       DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, created_at = now()
       RETURNING id, user_id, product_id, rating, comment, created_at`,
      [req.user.id, req.params.id, rating, comment],
    );
    res.status(201).json({ review: { ...inserted.rows[0], author: req.user.name } });
  } catch (error) {
    next(error);
  }
});

router.post('/reservations', requireAuth, async (req, res, next) => {
  try {
    const variantId = Number(req.body.variantId);
    const quantity = Number(req.body.quantity || 1);
    if (!variantId || !Number.isInteger(quantity) || quantity < 1 || quantity > 5) {
      throw httpError(400, 'Количината за резервација е од 1 до 5.');
    }
    const reservation = await withTransaction(async (client) => {
      await releaseExpiredReservations(client);
      const variant = await lockVariant(client, variantId);
      const existing = await ownReservation(client, req.user.id, variantId);
      if (existing) throw httpError(409, 'Веќе имате активна резервација за оваа варијанта.');
      if (availableOf(variant) < quantity) throw httpError(409, 'Нема доволно слободна залиха за резервација.');
      await client.query(
        `UPDATE product_variants SET reserved = reserved + $1 WHERE id = $2`,
        [quantity, variantId],
      );
      const inserted = await client.query(
        `INSERT INTO reservations (user_id, variant_id, quantity, expires_at)
         VALUES ($1, $2, $3, now() + interval '24 hours')
         RETURNING id, quantity, expires_at, status`,
        [req.user.id, variantId, quantity],
      );
      return {
        ...inserted.rows[0],
        productName: variant.product_name,
        size: variant.size,
        color: variant.color,
      };
    });
    res.status(201).json({ reservation });
  } catch (error) {
    next(error);
  }
});

router.get('/reservations', requireAuth, async (req, res, next) => {
  try {
    await withTransaction(async (client) => releaseExpiredReservations(client));
    const result = await getPool().query(
      `SELECT r.id, r.quantity, r.expires_at, r.status, p.name AS product_name, v.size, v.color, p.id AS product_id
       FROM reservations r
       JOIN product_variants v ON v.id = r.variant_id
       JOIN products p ON p.id = v.product_id
       WHERE r.user_id = $1
       ORDER BY r.created_at DESC`,
      [req.user.id],
    );
    res.json({ reservations: result.rows });
  } catch (error) {
    next(error);
  }
});

router.delete('/reservations/:id', requireAuth, async (req, res, next) => {
  try {
    await withTransaction(async (client) => {
      await releaseExpiredReservations(client);
      const result = await client.query(
        `SELECT * FROM reservations WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [req.params.id, req.user.id],
      );
      const reservation = result.rows[0];
      if (!reservation) throw httpError(404, 'Резервацијата не постои.');
      if (reservation.status !== 'active') throw httpError(409, 'Резервацијата веќе не е активна.');
      await client.query(
        `UPDATE product_variants SET reserved = GREATEST(reserved - $1, 0) WHERE id = $2`,
        [reservation.quantity, reservation.variant_id],
      );
      await client.query(`UPDATE reservations SET status = 'cancelled' WHERE id = $1`, [reservation.id]);
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

export default router;
