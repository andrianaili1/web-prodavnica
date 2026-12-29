import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { mkd } from '../format';
import { useCart } from '../state';
import { CardModal, emptyCard, validateCard } from '../components/CardForm';

export default function Checkout() {
  const { items, subtotal, clearLocal } = useCart();
  const navigate = useNavigate();
  const [form, setForm] = useState({ address: '', city: 'Скопје', phone: '', method: 'cash' });
  const [promotion, setPromotion] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [card, setCard] = useState(emptyCard);
  const [cardOpen, setCardOpen] = useState(false);
  const [stripeEnabled, setStripeEnabled] = useState(false);

  useEffect(() => {
    api('/api/promotion').then((data) => setPromotion(data.promotion)).catch(() => {});
    api('/api/health').then((data) => setStripeEnabled(data.payments === 'stripe')).catch(() => {});
  }, []);

  const demoCard = form.method === 'card' && !stripeEnabled;

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function submit(event) {
    event.preventDefault();
    setError('');
    if (form.address.trim().length < 4 || form.city.trim().length < 2 || form.phone.trim().length < 6) {
      setError('Внесете адреса, град и телефон.');
      return;
    }
    if (demoCard) {
      setCardOpen(true);
      return;
    }
    placeOrder();
  }

  async function placeOrder(event) {
    event?.preventDefault();
    setError('');
    if (demoCard) {
      const cardError = validateCard(card);
      if (cardError) {
        setError(cardError);
        return;
      }
    }
    setBusy(true);
    try {
      const data = await api('/api/orders', { method: 'POST', body: form });
      if (data.checkout?.url) {
        window.location.href = data.checkout.url;
        return;
      }
      let checkoutMessage = data.checkout?.message || 'Нарачката е успешно креирана.';
      if (data.checkout?.simulated) {
        try {
          await api(`/api/orders/payments/simulate/${data.order.id}`, { method: 'POST' });
          checkoutMessage = 'Плаќањето со картичка е успешно (тест режим).';
        } catch (err) {
          checkoutMessage = err.message;
        }
      }
      setCard(emptyCard);
      navigate(`/naracka/${data.order.id}`, { state: { checkoutMessage } });
      clearLocal();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (!items.length) {
    return (
      <section className="narrow">
        <h1>Плаќање</h1>
        <p>Кошничката е празна.</p>
      </section>
    );
  }

  const discount = promotion ? Math.round(subtotal * Number(promotion.discount_percentage)) / 100 : 0;
  const shipping = promotion?.free_shipping || subtotal >= 3000 ? 0 : 150;

  return (
    <section className="split-page">
      <form className="stack-form" onSubmit={submit}>
        <h1>Плаќање</h1>
        <label>
          Адреса
          <input value={form.address} onChange={(event) => setField('address', event.target.value)} required />
        </label>
        <label>
          Град
          <input value={form.city} onChange={(event) => setField('city', event.target.value)} required />
        </label>
        <label>
          Телефон
          <input type="tel" value={form.phone} onChange={(event) => setField('phone', event.target.value)} required />
        </label>
        <fieldset>
          <legend>Начин на плаќање</legend>
          <label className="radio"><input type="radio" name="method" checked={form.method === 'cash'} onChange={() => setField('method', 'cash')} /> Готовина при достава</label>
          <label className="radio"><input type="radio" name="method" checked={form.method === 'card'} onChange={() => setField('method', 'card')} /> Картичка преку Stripe</label>
        </fieldset>
        {form.method === 'card' && stripeEnabled && (
          <p className="hint">По потврдата ќе бидете пренасочени на Stripe за внесување на картичката.</p>
        )}
        {error && !cardOpen && <p className="error">{error}</p>}
        <button className="button" disabled={busy} type="submit">
          {busy ? 'Се обработува…' : demoCard ? 'Продолжи кон плаќање' : 'Потврди нарачка'}
        </button>
      </form>
      {cardOpen && (
        <CardModal
          card={card}
          onChange={(next) => { setCard(next); setError(''); }}
          error={error}
          busy={busy}
          amount={mkd(subtotal - discount + shipping)}
          onSubmit={placeOrder}
          onClose={() => { setCardOpen(false); setError(''); }}
        />
      )}
      <aside className="summary">
        <h2>Преглед</h2>
        {items.map((item) => (
          <p key={item.id}>{item.name} · {item.size} × {item.quantity}<span>{mkd(item.price * item.quantity)}</span></p>
        ))}
        <hr />
        <p>Меѓузбир<span>{mkd(subtotal)}</span></p>
        {discount > 0 && <p>Попуст ({promotion.title})<span>−{mkd(discount)}</span></p>}
        <p>Достава<span>{mkd(shipping)}</span></p>
        <p><strong>Вкупно</strong><strong>{mkd(subtotal - discount + shipping)}</strong></p>
      </aside>
    </section>
  );
}
