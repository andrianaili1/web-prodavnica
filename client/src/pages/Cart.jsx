import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { mkd, salePrice } from '../format';
import { useCart } from '../state';

function CartRow({ item, promotion, run }) {
  const { updateItem, changeVariant, removeItem } = useCart();
  const [variants, setVariants] = useState(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    let active = true;
    api(`/api/products/${item.product_id}`)
      .then((data) => { if (active) setVariants(data.variants); })
      .catch(() => {});
    return () => { active = false; };
  }, [item.product_id]);

  const current = variants?.find((variant) => variant.id === item.variant_id);
  const sku = item.sku || current?.sku;
  const sizes = variants?.filter((variant) => variant.color === item.color) || [];
  const stock = current ? Number(current.available) : Number(item.available ?? (item.stock - item.reserved));
  const maxQty = Math.max(item.quantity, Math.min(stock || item.quantity, 10));
  const discount = Number(promotion?.discount_percentage || 0);
  const finalPrice = Math.round(salePrice(item.price, promotion));

  return (
    <li className="cart-row">
      <Link to={`/proizvod/${item.product_id}`} className="cart-photo" tabIndex={-1} aria-hidden="true">
        {item.image && <img src={item.image} alt="" />}
      </Link>
      <div className="cart-cells">
        <div className="cart-product">
          <Link to={`/proizvod/${item.product_id}`}><strong>{item.name}</strong></Link>
          {sku && <small>Код на производ: {sku}</small>}
          <small>Големина: {item.size} · {item.color}</small>
          {editing ? (
            <select
              aria-label="Избери големина"
              value={item.variant_id}
              onChange={(event) => {
                const next = sizes.find((variant) => variant.id === Number(event.target.value));
                setEditing(false);
                if (next) run(() => changeVariant(item, next));
              }}
            >
              {sizes.map((variant) => (
                <option key={variant.id} value={variant.id} disabled={variant.id !== item.variant_id && variant.available < item.quantity}>
                  {variant.size}
                </option>
              ))}
            </select>
          ) : (
            <button type="button" className="text-button" disabled={!sizes.length} onClick={() => setEditing(true)}>
              Променете ја големината
            </button>
          )}
        </div>
        <span data-label="Цена">{mkd(item.price)}</span>
        <span data-label="Попуст">{discount ? `${discount}%` : '—'}</span>
        <span data-label="Со попуст">{mkd(finalPrice)}</span>
        <span data-label="Количина">
          <select aria-label="Количина" value={item.quantity} onChange={(event) => run(() => updateItem(item.id, Number(event.target.value)))}>
            {Array.from({ length: maxQty }, (_, i) => i + 1).map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </span>
        <strong data-label="Вкупно">{mkd(finalPrice * item.quantity)}</strong>
        <button type="button" className="cart-remove" aria-label={`Отстрани ${item.name}`} onClick={() => run(() => removeItem(item.id))}>×</button>
      </div>
    </li>
  );
}

export default function Cart() {
  const { items, subtotal } = useCart();
  const [promotion, setPromotion] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/promotion').then((data) => setPromotion(data.promotion)).catch(() => {});
  }, []);

  async function run(action) {
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!items.length) {
    return (
      <section className="narrow">
        <h1>Кошничка</h1>
        <p>Кошничката е празна.</p>
        <Link className="button" to="/katalog">Кон производите</Link>
      </section>
    );
  }

  const discount = promotion ? Math.round(subtotal * Number(promotion.discount_percentage)) / 100 : 0;

  return (
    <section className="wide cart-page">
      <h1>Кошничка</h1>
      {error && <p className="error">{error}</p>}
      <div className="cart-head" aria-hidden="true">
        <span>Производ</span><span>Цена</span><span>Попуст</span><span>Со попуст</span><span>Количина</span><span>Вкупно</span><span />
      </div>
      <ul className="cart-list">
        {items.map((item) => <CartRow key={item.id} item={item} promotion={promotion} run={run} />)}
      </ul>
      <div className="cart-footer">
        <p>Вкупно <strong>{mkd(subtotal - discount)}</strong></p>
        <Link className="button cart-pay" to="/plakanje">Плати</Link>
      </div>
    </section>
  );
}
