import crypto from 'crypto';
import { Router } from 'express';
import { getPool, withTransaction } from '../db.js';
import { httpError } from '../auth.js';

const router = Router();

function digest(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

router.use((req, res, next) => {
  const expected = process.env.WAREHOUSE_API_KEY;
  const given = req.get('x-warehouse-key') || '';
  if (!expected || !crypto.timingSafeEqual(digest(expected), digest(given))) {
    return next(httpError(401, 'Невалиден клуч на надворешниот систем.'));
  }
  return next();
});

router.get('/stock', async (req, res, next) => {
  try {
    const result = await getPool().query(
      `SELECT v.sku, p.name, v.size, v.color, v.stock, v.reserved
       FROM product_variants v JOIN products p ON p.id = v.product_id ORDER BY v.sku`,
    );
    res.json({ items: result.rows });
  } catch (error) {
    next(error);
  }
});

router.post('/stock', async (req, res, next) => {
  try {
    const sku = String(req.body.sku || '').trim();
    const stock = Number(req.body.stock);
    if (!sku || !Number.isInteger(stock) || stock < 0) throw httpError(400, 'Пратете SKU и залиха.');
    const updated = await getPool().query(
      `UPDATE product_variants
       SET stock = $1
       WHERE sku = $2 AND $1 >= reserved
       RETURNING id, sku, stock, reserved`,
      [stock, sku],
    );
    if (!updated.rows[0]) {
      throw httpError(409, 'SKU не постои или новата залиха е под резервираната количина.');
    }
    res.json({ variant: updated.rows[0] });
  } catch (error) {
    next(error);
  }
});

router.post('/delivery', async (req, res, next) => {
  try {
    const trackingCode = String(req.body.trackingCode || '').trim();
    const status = String(req.body.status || '');
    if (!trackingCode || !['shipped', 'delivered'].includes(status)) {
      throw httpError(400, 'Пратете trackingCode и статус shipped или delivered.');
    }
    await withTransaction(async (client) => {
      const found = await client.query(
        `SELECT o.id, o.status, p.method, p.status AS payment_status
         FROM deliveries d JOIN orders o ON o.id = d.order_id JOIN payments p ON p.order_id = o.id
         WHERE d.tracking_code = $1 FOR UPDATE OF o`,
        [trackingCode],
      );
      const order = found.rows[0];
      if (!order) throw httpError(404, 'Пратката не постои.');
      if (order.status === 'cancelled') throw httpError(409, 'Нарачката е откажана.');
      if (order.method === 'card' && order.payment_status !== 'paid') throw httpError(409, 'Нарачката не е платена.');
      await client.query(
        `UPDATE deliveries SET status = $1::text,
           shipping_date = COALESCE(shipping_date, now()),
           confirmation_date = CASE WHEN $1::text = 'delivered' THEN now() ELSE confirmation_date END,
           receipt_confirmed = ($1::text = 'delivered')
         WHERE order_id = $2`,
        [status, order.id],
      );
      await client.query(`UPDATE orders SET status = $1 WHERE id = $2`, [status, order.id]);
      if (status === 'delivered' && order.method === 'cash') {
        await client.query(`UPDATE payments SET status = 'paid', paid_at = now() WHERE order_id = $1`, [order.id]);
      }
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

export default router;
