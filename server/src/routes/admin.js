import { Router } from 'express';
import multer from 'multer';
import { getPool, withTransaction } from '../db.js';
import { httpError, requireAdmin } from '../auth.js';
import { allowedImages, storeImage } from '../storage.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.use(requireAdmin);

router.get('/summary', async (req, res, next) => {
  try {
    const [orders, products, low, openRequests] = await Promise.all([
      getPool().query(
        `SELECT COUNT(*)::int AS count, COALESCE(SUM(total), 0) AS revenue
         FROM orders WHERE status <> 'cancelled'`,
      ),
      getPool().query(`SELECT COUNT(*)::int AS count FROM products WHERE active`),
      getPool().query(
        `SELECT p.name, v.size, v.color, v.sku, v.stock, v.reserved
         FROM product_variants v JOIN products p ON p.id = v.product_id
         WHERE (v.stock - v.reserved) <= 3
         ORDER BY v.stock - v.reserved, p.name
         LIMIT 12`,
      ),
      getPool().query(`SELECT COUNT(*)::int AS count FROM order_requests WHERE status = 'open'`),
    ]);
    res.json({
      orders: orders.rows[0].count,
      revenue: Number(orders.rows[0].revenue),
      products: products.rows[0].count,
      lowStock: low.rows,
      openRequests: openRequests.rows[0].count,
    });
  } catch (error) {
    next(error);
  }
});

router.get('/products', async (req, res, next) => {
  try {
    const result = await getPool().query(
      `SELECT p.id, p.name, p.price, p.active, c.name AS category_name,
              COALESCE(SUM(v.stock), 0)::int AS stock,
              COALESCE(SUM(v.reserved), 0)::int AS reserved
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN product_variants v ON v.product_id = p.id
       GROUP BY p.id, c.name
       ORDER BY p.id DESC`,
    );
    res.json({ products: result.rows });
  } catch (error) {
    next(error);
  }
});

router.post('/products', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const price = Number(req.body.price);
    const categoryId = Number(req.body.categoryId);
    const image = String(req.body.image || '').trim();
    const variants = Array.isArray(req.body.variants) ? req.body.variants : [];
    if (name.length < 2 || !categoryId || !(price >= 0)) throw httpError(400, 'Пополнете име, категорија и цена.');
    if (!variants.length) throw httpError(400, 'Додадете барем една варијанта со големина, боја и залиха.');
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const product = await client.query(
        `INSERT INTO products (category_id, name, description, price, image)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [categoryId, name, description, price, image || null],
      );
      if (image) {
        await client.query(
          `INSERT INTO product_images (product_id, url, sort_order) VALUES ($1, $2, 0)`,
          [product.rows[0].id, image],
        );
      }
      for (const variant of variants) {
        const size = String(variant.size || '').trim();
        const color = String(variant.color || '').trim();
        const stock = Number(variant.stock || 0);
        const sku = String(variant.sku || `VL-${Date.now()}-${size}-${color}`).trim();
        if (!size || !color || !Number.isInteger(stock) || stock < 0) throw httpError(400, 'Секоја варијанта треба да има големина, боја и залиха.');
        await client.query(
          `INSERT INTO product_variants (product_id, size, color, sku, stock)
           VALUES ($1, $2, $3, $4, $5)`,
          [product.rows[0].id, size, color, sku, stock],
        );
      }
      await client.query('COMMIT');
      res.status(201).json({ product: product.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK');
      if (error.code === '23505') throw httpError(409, 'SKU шифрата веќе постои.');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    next(error);
  }
});

router.post('/products/:id/images', upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) throw httpError(400, 'Нема прикачена фотографија.');
    if (!allowedImages[req.file.mimetype]) throw httpError(400, 'Дозволени се JPG, PNG и WEBP фотографии.');
    const product = await getPool().query(`SELECT id, image FROM products WHERE id = $1`, [req.params.id]);
    if (!product.rows[0]) throw httpError(404, 'Производот не постои.');
    const url = await storeImage(req.file.buffer, req.file.mimetype);
    const count = await getPool().query(`SELECT COUNT(*)::int AS count FROM product_images WHERE product_id = $1`, [req.params.id]);
    await getPool().query(
      `INSERT INTO product_images (product_id, url, sort_order) VALUES ($1, $2, $3)`,
      [req.params.id, url, count.rows[0].count],
    );
    if (!product.rows[0].image) {
      await getPool().query(`UPDATE products SET image = $1 WHERE id = $2`, [url, req.params.id]);
    }
    res.status(201).json({ url });
  } catch (error) {
    next(error);
  }
});

router.patch('/variants/:id', async (req, res, next) => {
  try {
    const stock = Number(req.body.stock);
    if (!Number.isInteger(stock) || stock < 0) throw httpError(400, 'Залихата треба да е цел број, 0 или поголем.');
    const updated = await getPool().query(
      `UPDATE product_variants SET stock = $1 WHERE id = $2 AND reserved <= $1 RETURNING id, stock, reserved, sku`,
      [stock, req.params.id],
    );
    if (!updated.rows[0]) throw httpError(409, 'Залихата не може да биде помала од веќе резервираната количина.');
    res.json({ variant: updated.rows[0] });
  } catch (error) {
    next(error);
  }
});

router.get('/orders', async (req, res, next) => {
  try {
    const result = await getPool().query(
      `SELECT o.id, o.code, o.total, o.status, o.created_at, u.name AS customer,
              p.method AS payment_method, p.status AS payment_status,
              d.status AS delivery_status, d.city
       FROM orders o
       JOIN users u ON u.id = o.user_id
       JOIN payments p ON p.order_id = o.id
       JOIN deliveries d ON d.order_id = o.id
       ORDER BY o.created_at DESC`,
    );
    res.json({ orders: result.rows });
  } catch (error) {
    next(error);
  }
});

router.patch('/orders/:id', async (req, res, next) => {
  try {
    const deliveryStatus = String(req.body.deliveryStatus || '');
    const allowed = ['created', 'processing', 'shipped', 'delivered'];
    if (!allowed.includes(deliveryStatus)) throw httpError(400, 'Непознат статус на достава.');
    await withTransaction(async (client) => {
      const order = await client.query(`SELECT id, status FROM orders WHERE id = $1 FOR UPDATE`, [req.params.id]);
      if (!order.rows[0]) throw httpError(404, 'Нарачката не постои.');
      if (order.rows[0].status === 'cancelled') throw httpError(409, 'Нарачката е откажана.');
      const payment = (await client.query(`SELECT method, status FROM payments WHERE order_id = $1`, [req.params.id])).rows[0];
      if (payment.method === 'card' && payment.status !== 'paid' && deliveryStatus !== 'created') {
        throw httpError(409, 'Нарачката сè уште не е платена со картичка.');
      }
      await client.query(`UPDATE deliveries SET status = $1::text,
        shipping_date = CASE WHEN $1::text = 'shipped' AND shipping_date IS NULL THEN now() ELSE shipping_date END,
        confirmation_date = CASE WHEN $1::text = 'delivered' THEN now() ELSE confirmation_date END,
        receipt_confirmed = CASE WHEN $1::text = 'delivered' THEN true ELSE receipt_confirmed END
        WHERE order_id = $2`, [deliveryStatus, req.params.id]);
      await client.query(`UPDATE orders SET status = $1 WHERE id = $2`, [deliveryStatus, req.params.id]);
      if (deliveryStatus === 'delivered' && payment.method === 'cash') {
        await client.query(`UPDATE payments SET status = 'paid', paid_at = now() WHERE order_id = $1`, [req.params.id]);
      }
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.get('/promotions', async (req, res, next) => {
  try {
    const result = await getPool().query(`SELECT * FROM promotions ORDER BY start_date DESC`);
    res.json({ promotions: result.rows });
  } catch (error) {
    next(error);
  }
});

router.post('/promotions', async (req, res, next) => {
  try {
    const title = String(req.body.title || '').trim();
    const startDate = req.body.startDate;
    const endDate = req.body.endDate;
    const discount = Number(req.body.discountPercentage || 0);
    const freeShipping = Boolean(req.body.freeShipping);
    if (title.length < 2 || !startDate || !endDate) throw httpError(400, 'Пополнете назив и период.');
    if (!(discount >= 0 && discount <= 100)) throw httpError(400, 'Попустот е меѓу 0 и 100.');
    if (new Date(endDate) < new Date(startDate)) throw httpError(400, 'Крајниот датум е пред почетниот.');
    const inserted = await getPool().query(
      `INSERT INTO promotions (admin_id, title, start_date, end_date, free_shipping, discount_percentage, active)
       VALUES ($1, $2, $3, $4, $5, $6, true) RETURNING *`,
      [req.user.id, title, startDate, endDate, freeShipping, discount],
    );
    res.status(201).json({ promotion: inserted.rows[0] });
  } catch (error) {
    next(error);
  }
});

router.patch('/promotions/:id', async (req, res, next) => {
  try {
    const updated = await getPool().query(
      `UPDATE promotions SET active = $1 WHERE id = $2 RETURNING *`,
      [Boolean(req.body.active), req.params.id],
    );
    if (!updated.rows[0]) throw httpError(404, 'Промоцијата не постои.');
    res.json({ promotion: updated.rows[0] });
  } catch (error) {
    next(error);
  }
});

router.get('/products/:id/variants', async (req, res, next) => {
  try {
    const result = await getPool().query(
      `SELECT id, size, color, sku, stock, reserved FROM product_variants WHERE product_id = $1 ORDER BY color, id`,
      [req.params.id],
    );
    res.json({ variants: result.rows });
  } catch (error) {
    next(error);
  }
});

router.patch('/products/:id', async (req, res, next) => {
  try {
    const price = req.body.price === undefined ? null : Number(req.body.price);
    const active = req.body.active === undefined ? null : Boolean(req.body.active);
    if (price !== null && !(price >= 0)) throw httpError(400, 'Невалидна цена.');
    const updated = await getPool().query(
      `UPDATE products SET price = COALESCE($1, price), active = COALESCE($2, active) WHERE id = $3 RETURNING *`,
      [price, active, req.params.id],
    );
    if (!updated.rows[0]) throw httpError(404, 'Производот не постои.');
    res.json({ product: updated.rows[0] });
  } catch (error) {
    next(error);
  }
});

router.get('/users', async (req, res, next) => {
  try {
    const result = await getPool().query(`SELECT id, name, username, email, role, status FROM users ORDER BY id`);
    res.json({ users: result.rows });
  } catch (error) {
    next(error);
  }
});

router.patch('/users/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (id === req.user.id) throw httpError(400, 'Не можете да го менувате сопствениот администраторски профил.');
    const role = req.body.role ?? null;
    const status = req.body.status ?? null;
    if (role && !['customer', 'admin'].includes(role)) throw httpError(400, 'Непозната улога.');
    if (status && !['active', 'blocked'].includes(status)) throw httpError(400, 'Непознат статус.');
    const updated = await getPool().query(
      `UPDATE users SET role = COALESCE($1, role), status = COALESCE($2, status) WHERE id = $3
       RETURNING id, name, username, email, role, status`,
      [role, status, id],
    );
    if (!updated.rows[0]) throw httpError(404, 'Корисникот не постои.');
    if (status === 'blocked') {
      await getPool().query(`UPDATE refresh_tokens SET revoked = true WHERE user_id = $1`, [id]);
    }
    res.json({ user: updated.rows[0] });
  } catch (error) {
    next(error);
  }
});

router.get('/requests', async (req, res, next) => {
  try {
    const result = await getPool().query(
      `SELECT r.id, r.type, r.message, r.status, r.created_at, o.code, u.name AS customer
       FROM order_requests r JOIN orders o ON o.id = r.order_id JOIN users u ON u.id = r.user_id
       ORDER BY r.created_at DESC`,
    );
    res.json({ requests: result.rows });
  } catch (error) {
    next(error);
  }
});

router.patch('/requests/:id', async (req, res, next) => {
  try {
    await getPool().query(`UPDATE order_requests SET status = 'closed' WHERE id = $1`, [req.params.id]);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

export default router;
