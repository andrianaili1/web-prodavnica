import { httpError } from './auth.js';

export async function releaseExpiredReservations(client) {
  // Сите промени на залиха одат една по една, за да нема мртва блокада и препродажба.
  await client.query('SELECT pg_advisory_xact_lock(4242)');
  const expired = await client.query(
    `SELECT id, variant_id, quantity
     FROM reservations
     WHERE status = 'active' AND expires_at < now()
     FOR UPDATE`,
  );
  for (const row of expired.rows) {
    await client.query(
      `UPDATE product_variants
       SET reserved = GREATEST(reserved - $1, 0)
       WHERE id = $2`,
      [row.quantity, row.variant_id],
    );
    await client.query(`UPDATE reservations SET status = 'expired' WHERE id = $1`, [row.id]);
  }
}

export async function lockVariant(client, variantId) {
  const result = await client.query(
    `SELECT v.*, p.name AS product_name, p.price, p.active, p.id AS product_id
     FROM product_variants v
     JOIN products p ON p.id = v.product_id
     WHERE v.id = $1
     FOR UPDATE OF v`,
    [variantId],
  );
  const variant = result.rows[0];
  if (!variant || !variant.active) throw httpError(404, 'Производот не е достапен.');
  return variant;
}

export function availableOf(variant, ownReserved = 0) {
  return variant.stock - variant.reserved + ownReserved;
}

export async function ownReservation(client, userId, variantId) {
  const result = await client.query(
    `SELECT id, quantity FROM reservations
     WHERE user_id = $1 AND variant_id = $2 AND status = 'active' AND expires_at > now()
     FOR UPDATE`,
    [userId, variantId],
  );
  return result.rows[0] || null;
}
