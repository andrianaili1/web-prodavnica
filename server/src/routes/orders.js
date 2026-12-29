import { Router } from 'express';
import Stripe from 'stripe';
import { getPool, withTransaction } from '../db.js';
import { httpError, requireAdmin, requireAuth } from '../auth.js';
import { availableOf, lockVariant, ownReservation, releaseExpiredReservations } from '../inventory.js';

const router = Router();

function orderCode() {
  return String(2600000 + Math.floor(Math.random() * 900000));
}

function stripeClient() {
  return new Stripe(process.env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2, timeout: 15000 });
}

async function loadOrder(orderId, userId) {
  const params = [orderId];
  let userClause = '';
  if (userId) {
    params.push(userId);
    userClause = 'AND o.user_id = $2';
  }
  const order = await getPool().query(
    `SELECT o.*, d.status AS delivery_status, d.courier, d.address, d.city, d.phone,
            d.shipping_date, d.confirmation_date, d.receipt_confirmed, d.tracking_code,
            p.method AS payment_method, p.status AS payment_status, p.id AS payment_id
     FROM orders o
     JOIN deliveries d ON d.order_id = o.id
     JOIN payments p ON p.order_id = o.id
     WHERE o.id = $1 ${userClause}`,
    params,
  );
  if (!order.rows[0]) return null;
  const items = await getPool().query(
    `SELECT * FROM order_items WHERE order_id = $1 ORDER BY id`,
    [orderId],
  );
  const requests = await getPool().query(
    `SELECT id, type, message, status, created_at FROM order_requests WHERE order_id = $1 ORDER BY id`,
    [orderId],
  );
  const reviews = await getPool().query(
    `SELECT id, product_id, rating, comment, created_at FROM reviews
     WHERE user_id = $1 AND product_id IN (SELECT product_id FROM order_items WHERE order_id = $2)`,
    [order.rows[0].user_id, orderId],
  );
  return {
    ...order.rows[0],
    items: items.rows,
    requests: requests.rows,
    reviews: reviews.rows,
    stripe_enabled: Boolean(process.env.STRIPE_SECRET_KEY),
  };
}

async function markPaid(orderId, paymentIntent = null) {
  return withTransaction(async (client) => {
    const order = await client.query(`SELECT status FROM orders WHERE id = $1 FOR UPDATE`, [orderId]);
    if (!order.rows[0]) return false;
    const payment = await client.query(
      `UPDATE payments SET status = 'paid', paid_at = now(), stripe_payment_intent = COALESCE($2, stripe_payment_intent)
       WHERE order_id = $1 AND method = 'card' AND status = 'pending'
       RETURNING id`,
      [orderId, paymentIntent],
    );
    if (!payment.rows[0]) return false;
    await client.query(`UPDATE orders SET status = 'processing' WHERE id = $1 AND status = 'created'`, [orderId]);
    await client.query(`UPDATE deliveries SET status = 'processing' WHERE order_id = $1 AND status = 'created'`, [orderId]);
    return true;
  });
}

async function startCheckout(orderId, code, total) {
  if (!process.env.STRIPE_SECRET_KEY) return { simulated: true };
  try {
    const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
    const session = await stripeClient().checkout.sessions.create({
      mode: 'payment',
      success_url: `${clientUrl}/naracka/${orderId}?paid=1`,
      cancel_url: `${clientUrl}/naracka/${orderId}?cancelled=1`,
      client_reference_id: String(orderId),
      metadata: { orderId: String(orderId) },
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'mkd',
          unit_amount: Math.round(Number(total) * 100),
          product_data: { name: `Нарачка VELA #${code}` },
        },
      }],
    });
    await getPool().query(`UPDATE payments SET stripe_session_id = $1 WHERE order_id = $2`, [session.id, orderId]);
    return { url: session.url };
  } catch (error) {
    console.error(error);
    return {
      unavailable: true,
      message: 'Stripe моментално не е достапен. Нарачката е зачувана и плаќањето можете да го повторите.',
    };
  }
}

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const address = String(req.body.address || '').trim();
    const city = String(req.body.city || '').trim();
    const phone = String(req.body.phone || '').trim();
    const method = req.body.method === 'card' ? 'card' : 'cash';
    if (address.length < 4 || city.length < 2 || phone.length < 6) {
      throw httpError(400, 'Внесете адреса, град и телефон.');
    }

    const created = await withTransaction(async (client) => {
      await releaseExpiredReservations(client);
      const bag = await client.query(`SELECT id FROM shopping_bags WHERE user_id = $1 FOR UPDATE`, [req.user.id]);
      if (!bag.rows[0]) throw httpError(400, 'Кошничката е празна.');
      const items = await client.query(
        `SELECT i.quantity, i.variant_id FROM shopping_bag_items i WHERE i.bag_id = $1 ORDER BY i.variant_id`,
        [bag.rows[0].id],
      );
      if (!items.rows.length) throw httpError(400, 'Кошничката е празна.');

      const locked = [];
      for (const item of items.rows) {
        const variant = await lockVariant(client, item.variant_id);
        const own = await ownReservation(client, req.user.id, item.variant_id);
        if (availableOf(variant, own?.quantity || 0) < item.quantity) {
          throw httpError(409, `„${variant.product_name}“ веќе нема доволно залиха. Освежете ја кошничката.`);
        }
        locked.push({ item, variant, own });
      }

      const promoResult = await client.query(
        `SELECT * FROM promotions
         WHERE active AND start_date <= CURRENT_DATE AND end_date >= CURRENT_DATE
         ORDER BY discount_percentage DESC LIMIT 1`,
      );
      const promo = promoResult.rows[0];
      const subtotal = locked.reduce((sum, row) => sum + Number(row.variant.price) * row.item.quantity, 0);
      const discount = promo ? Math.round(subtotal * Number(promo.discount_percentage)) / 100 : 0;
      const shipping = promo?.free_shipping || subtotal >= 3000 ? 0 : 150;
      const total = subtotal - discount + shipping;

      let orderRow;
      for (let attempt = 0; attempt < 5 && !orderRow; attempt += 1) {
        const inserted = await client.query(
          `INSERT INTO orders (code, user_id, status, subtotal, discount, shipping, total, promotion_id)
           VALUES ($1, $2, 'created', $3, $4, $5, $6, $7)
           ON CONFLICT (code) DO NOTHING RETURNING *`,
          [orderCode(), req.user.id, subtotal, discount, shipping, total, promo?.id || null],
        );
        orderRow = inserted.rows[0];
      }
      if (!orderRow) throw httpError(500, 'Не успеавме да создадеме шифра на нарачка.');

      for (const row of locked) {
        const unit = Number(row.variant.price);
        await client.query(
          `INSERT INTO order_items
           (order_id, product_id, variant_id, product_name, size, color, quantity, unit_price, subtotal)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            orderRow.id, row.variant.product_id, row.variant.id, row.variant.product_name,
            row.variant.size, row.variant.color, row.item.quantity, unit, unit * row.item.quantity,
          ],
        );
        await client.query(
          `UPDATE product_variants SET stock = stock - $1, reserved = GREATEST(reserved - $2, 0) WHERE id = $3`,
          [row.item.quantity, row.own?.quantity || 0, row.variant.id],
        );
        if (row.own) {
          await client.query(`UPDATE reservations SET status = 'consumed' WHERE id = $1`, [row.own.id]);
        }
      }

      await client.query(`DELETE FROM shopping_bag_items WHERE bag_id = $1`, [bag.rows[0].id]);
      await client.query(
        `INSERT INTO payments (order_id, amount, method, status) VALUES ($1, $2, $3, 'pending')`,
        [orderRow.id, total, method],
      );
      await client.query(
        `INSERT INTO deliveries (order_id, status, address, city, phone, tracking_code)
         VALUES ($1, 'created', $2, $3, $4, $5)`,
        [orderRow.id, address, city, phone, `ELS${orderRow.code}`],
      );
      return { orderId: orderRow.id, code: orderRow.code, total };
    });

    const checkout = method === 'card' ? await startCheckout(created.orderId, created.code, created.total) : null;
    const order = await loadOrder(created.orderId, req.user.id);
    res.status(201).json({ order, checkout });
  } catch (error) {
    next(error);
  }
});

router.post('/payments/simulate/:orderId', requireAuth, async (req, res, next) => {
  try {
    if (process.env.STRIPE_SECRET_KEY) throw httpError(400, 'Симулацијата е исклучена кога Stripe е конфигуриран.');
    const order = await loadOrder(req.params.orderId, req.user.id);
    if (!order || order.status === 'cancelled' || !(await markPaid(order.id))) {
      throw httpError(404, 'Нема плаќање што чека потврда.');
    }
    res.json({ order: await loadOrder(order.id, req.user.id) });
  } catch (error) {
    next(error);
  }
});

router.post('/payments/retry/:orderId', requireAuth, async (req, res, next) => {
  try {
    const order = await loadOrder(req.params.orderId, req.user.id);
    if (!order || order.payment_method !== 'card' || order.payment_status !== 'pending' || order.status === 'cancelled') {
      throw httpError(404, 'Нема плаќање што чека потврда.');
    }
    const checkout = await startCheckout(order.id, order.code, order.total);
    if (!checkout.url) throw httpError(503, checkout.message || 'Stripe не е конфигуриран.');
    res.json({ checkout });
  } catch (error) {
    next(error);
  }
});

router.post('/payments/confirm/:orderId', requireAuth, async (req, res, next) => {
  try {
    const order = await loadOrder(req.params.orderId, req.user.id);
    if (!order) throw httpError(404, 'Нарачката не постои.');
    const payment = await getPool().query(`SELECT stripe_session_id FROM payments WHERE order_id = $1`, [order.id]);
    const sessionId = payment.rows[0]?.stripe_session_id;
    if (process.env.STRIPE_SECRET_KEY && sessionId && order.payment_status === 'pending') {
      const session = await stripeClient().checkout.sessions.retrieve(sessionId);
      if (session.payment_status === 'paid') await markPaid(order.id, session.payment_intent || null);
    }
    res.json({ order: await loadOrder(order.id, req.user.id) });
  } catch (error) {
    next(error);
  }
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const result = await getPool().query(
      `SELECT o.id, o.code, o.total, o.status, o.created_at,
              p.method AS payment_method, p.status AS payment_status,
              d.status AS delivery_status, d.courier,
              (SELECT pr.image FROM order_items oi JOIN products pr ON pr.id = oi.product_id
               WHERE oi.order_id = o.id ORDER BY oi.id LIMIT 1) AS image
       FROM orders o
       JOIN payments p ON p.order_id = o.id
       JOIN deliveries d ON d.order_id = o.id
       WHERE o.user_id = $1
       ORDER BY o.created_at DESC`,
      [req.user.id],
    );
    res.json({ orders: result.rows });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const order = await loadOrder(req.params.id, req.user.role === 'admin' ? null : req.user.id);
    if (!order) throw httpError(404, 'Нарачката не постои.');
    res.json({ order });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/receive', requireAuth, async (req, res, next) => {
  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId)) throw httpError(404, 'Нарачката не постои.');
    await withTransaction(async (client) => {
      const order = await client.query(
        `SELECT id, status FROM orders WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [orderId, req.user.id],
      );
      if (!order.rows[0]) throw httpError(404, 'Нарачката не постои.');
      const delivery = await client.query(
        `UPDATE deliveries SET status = 'delivered', confirmation_date = now(), receipt_confirmed = true
         WHERE order_id = $1 AND status = 'shipped' RETURNING id`,
        [orderId],
      );
      if (!delivery.rows[0] || order.rows[0].status === 'cancelled') {
        throw httpError(409, 'Може да се прифати само испратена нарачка.');
      }
      await client.query(`UPDATE orders SET status = 'delivered' WHERE id = $1`, [orderId]);
      await client.query(
        `UPDATE payments SET status = 'paid', paid_at = now() WHERE order_id = $1 AND method = 'cash' AND status = 'pending'`,
        [orderId],
      );
    });
    res.json({ order: await loadOrder(orderId, req.user.id) });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/requests', requireAuth, async (req, res, next) => {
  try {
    const type = req.body.type === 'exchange' ? 'exchange' : 'complaint';
    const message = String(req.body.message || '').trim();
    if (message.length < 8) throw httpError(400, 'Опишете го барањето со малку повеќе детали.');
    const order = await getPool().query(
      `SELECT id FROM orders WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id],
    );
    if (!order.rows[0]) throw httpError(404, 'Нарачката не постои.');
    const inserted = await getPool().query(
      `INSERT INTO order_requests (order_id, user_id, type, message)
       VALUES ($1, $2, $3, $4) RETURNING id, type, message, status, created_at`,
      [req.params.id, req.user.id, type, message],
    );
    res.status(201).json({ request: inserted.rows[0] });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/refund', requireAdmin, async (req, res, next) => {
  try {
    await withTransaction(async (client) => {
      await releaseExpiredReservations(client);
      const current = await client.query(`SELECT * FROM orders WHERE id = $1 FOR UPDATE`, [req.params.id]);
      if (!current.rows[0]) throw httpError(404, 'Нарачката не постои.');
      if (['cancelled', 'delivered'].includes(current.rows[0].status)) {
        throw httpError(409, 'Оваа нарачка веќе не може да се откаже.');
      }
      const payment = (await client.query(`SELECT * FROM payments WHERE order_id = $1 FOR UPDATE`, [req.params.id])).rows[0];
      if (payment?.stripe_payment_intent && payment.status === 'paid') {
        if (!process.env.STRIPE_SECRET_KEY) throw httpError(503, 'Stripe не е конфигуриран за поврат на средства.');
        try {
          await stripeClient().refunds.create(
            { payment_intent: payment.stripe_payment_intent },
            { idempotencyKey: `refund-order-${req.params.id}` },
          );
        } catch (error) {
          console.error(error);
          throw httpError(503, 'Stripe не успеа да го врати износот. Обидете се повторно, залихата не е вратена.');
        }
      }
      const items = await client.query(`SELECT * FROM order_items WHERE order_id = $1`, [req.params.id]);
      for (const item of items.rows) {
        if (!item.variant_id) continue;
        await client.query(
          `UPDATE product_variants SET stock = stock + $1 WHERE id = $2`,
          [item.quantity, item.variant_id],
        );
      }
      await client.query(`UPDATE orders SET status = 'cancelled' WHERE id = $1`, [req.params.id]);
      await client.query(
        `UPDATE payments SET status = $2 WHERE order_id = $1`,
        [req.params.id, payment?.status === 'paid' ? 'refunded' : 'cancelled'],
      );
      await client.query(`UPDATE deliveries SET status = 'cancelled' WHERE order_id = $1`, [req.params.id]);
    });
    res.json({ order: await loadOrder(req.params.id) });
  } catch (error) {
    next(error);
  }
});

export async function stripeWebhook(req, res) {
  if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) {
    return res.status(400).send('Stripe не е конфигуриран.');
  }
  let event;
  try {
    event = stripeClient().webhooks.constructEvent(
      req.body,
      req.headers['stripe-signature'],
      process.env.STRIPE_WEBHOOK_SECRET,
    );
  } catch {
    return res.status(400).send('Невалиден потпис.');
  }
  try {
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      const orderId = session.metadata?.orderId || session.client_reference_id;
      if (orderId && session.payment_status === 'paid') {
        await markPaid(orderId, session.payment_intent || null);
      }
    }
    res.json({ received: true });
  } catch (error) {
    console.error(error);
    res.status(500).send('Грешка при обработка.');
  }
}

export default router;
