import { Router } from 'express';
import { getPool, withTransaction } from '../db.js';
import { httpError, requireAuth } from '../auth.js';
import { availableOf, lockVariant, ownReservation, releaseExpiredReservations } from '../inventory.js';

const router = Router();

async function bagFor(client, userId) {
  const created = await client.query(
    `INSERT INTO shopping_bags (user_id) VALUES ($1)
     ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
     RETURNING id`,
    [userId],
  );
  return created.rows[0].id;
}

const cartSelect = `
  SELECT i.id, i.quantity, i.variant_id, v.size, v.color, v.sku, v.stock, v.reserved,
         p.id AS product_id, p.name, p.price, p.image
  FROM shopping_bag_items i
  JOIN product_variants v ON v.id = i.variant_id
  JOIN products p ON p.id = v.product_id
  WHERE i.bag_id = $1
  ORDER BY i.id
`;

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const bagId = await withTransaction(async (client) => bagFor(client, req.user.id));
    const items = await getPool().query(cartSelect, [bagId]);
    res.json({ items: items.rows });
  } catch (error) {
    next(error);
  }
});

router.post('/items', requireAuth, async (req, res, next) => {
  try {
    const variantId = Number(req.body.variantId);
    const quantity = Number(req.body.quantity || 1);
    if (!Number.isInteger(variantId) || !Number.isInteger(quantity) || quantity < 1) throw httpError(400, 'Невалидна количина.');
    const items = await withTransaction(async (client) => {
      await releaseExpiredReservations(client);
      const variant = await lockVariant(client, variantId);
      const own = await ownReservation(client, req.user.id, variantId);
      const bagId = await bagFor(client, req.user.id);
      const current = await client.query(
        `SELECT quantity FROM shopping_bag_items WHERE bag_id = $1 AND variant_id = $2`,
        [bagId, variantId],
      );
      const nextQty = (current.rows[0]?.quantity || 0) + quantity;
      if (availableOf(variant, own?.quantity || 0) < nextQty) {
        throw httpError(409, `Нема доволно залиха за ${variant.product_name}.`);
      }
      await client.query(
        `INSERT INTO shopping_bag_items (bag_id, variant_id, quantity)
         VALUES ($1, $2, $3)
         ON CONFLICT (bag_id, variant_id)
         DO UPDATE SET quantity = shopping_bag_items.quantity + EXCLUDED.quantity`,
        [bagId, variantId, quantity],
      );
      const listed = await client.query(cartSelect, [bagId]);
      return listed.rows;
    });
    res.status(201).json({ items });
  } catch (error) {
    next(error);
  }
});

router.patch('/items/:id', requireAuth, async (req, res, next) => {
  try {
    const quantity = Number(req.body.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) throw httpError(400, 'Количината треба да е најмалку 1.');
    const items = await withTransaction(async (client) => {
      await releaseExpiredReservations(client);
      const item = await client.query(
        `SELECT i.* FROM shopping_bag_items i
         JOIN shopping_bags b ON b.id = i.bag_id
         WHERE i.id = $1 AND b.user_id = $2
         FOR UPDATE`,
        [req.params.id, req.user.id],
      );
      if (!item.rows[0]) throw httpError(404, 'Ставката не е во кошничката.');
      const current = item.rows[0];
      const nextVariantId = req.body.variantId === undefined ? current.variant_id : Number(req.body.variantId);
      if (!Number.isInteger(nextVariantId)) throw httpError(400, 'Невалидна големина.');
      const variant = await lockVariant(client, nextVariantId);
      const own = await ownReservation(client, req.user.id, variant.id);
      let nextQty = quantity;
      if (nextVariantId !== current.variant_id) {
        const previous = await client.query(`SELECT product_id FROM product_variants WHERE id = $1`, [current.variant_id]);
        if (previous.rows[0]?.product_id !== variant.product_id) throw httpError(400, 'Невалидна големина.');
        const existing = await client.query(
          `SELECT id, quantity FROM shopping_bag_items WHERE bag_id = $1 AND variant_id = $2`,
          [current.bag_id, nextVariantId],
        );
        if (existing.rows[0]) {
          nextQty += existing.rows[0].quantity;
          await client.query(`DELETE FROM shopping_bag_items WHERE id = $1`, [existing.rows[0].id]);
        }
      }
      if (availableOf(variant, own?.quantity || 0) < nextQty) {
        throw httpError(409, 'Нема доволно залиха за бараната количина.');
      }
      await client.query(`UPDATE shopping_bag_items SET quantity = $1, variant_id = $2 WHERE id = $3`, [nextQty, nextVariantId, current.id]);
      const listed = await client.query(cartSelect, [item.rows[0].bag_id]);
      return listed.rows;
    });
    res.json({ items });
  } catch (error) {
    next(error);
  }
});

router.delete('/items/:id', requireAuth, async (req, res, next) => {
  try {
    const items = await withTransaction(async (client) => {
      const item = await client.query(
        `DELETE FROM shopping_bag_items i
         USING shopping_bags b
         WHERE i.id = $1 AND i.bag_id = b.id AND b.user_id = $2
         RETURNING i.bag_id`,
        [req.params.id, req.user.id],
      );
      if (!item.rows[0]) throw httpError(404, 'Ставката не е во кошничката.');
      const listed = await client.query(cartSelect, [item.rows[0].bag_id]);
      return listed.rows;
    });
    res.json({ items });
  } catch (error) {
    next(error);
  }
});

router.post('/merge', requireAuth, async (req, res, next) => {
  try {
    const incoming = Array.isArray(req.body.items) ? req.body.items : [];
    const items = await withTransaction(async (client) => {
      await releaseExpiredReservations(client);
      const bagId = await bagFor(client, req.user.id);
      for (const entry of incoming) {
        const variantId = Number(entry.variantId);
        const quantity = Number(entry.quantity || 1);
        if (!Number.isInteger(variantId) || !Number.isInteger(quantity) || quantity < 1) continue;
        const variant = await lockVariant(client, variantId).catch((error) => {
          if (error.status === 404) return null;
          throw error;
        });
        if (!variant) continue;
        const own = await ownReservation(client, req.user.id, variantId);
        const current = await client.query(
          `SELECT quantity FROM shopping_bag_items WHERE bag_id = $1 AND variant_id = $2`,
          [bagId, variantId],
        );
        const room = availableOf(variant, own?.quantity || 0) - (current.rows[0]?.quantity || 0);
        const add = Math.min(quantity, Math.max(room, 0));
        if (add < 1) continue;
        await client.query(
          `INSERT INTO shopping_bag_items (bag_id, variant_id, quantity)
           VALUES ($1, $2, $3)
           ON CONFLICT (bag_id, variant_id)
           DO UPDATE SET quantity = shopping_bag_items.quantity + EXCLUDED.quantity`,
          [bagId, variantId, add],
        );
      }
      const listed = await client.query(cartSelect, [bagId]);
      return listed.rows;
    });
    res.json({ items });
  } catch (error) {
    next(error);
  }
});

export default router;
