import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../api';
import { deliveryLabel, formatDate, mkd, paymentLabel } from '../format';
import { useAuth } from '../state';
import { CardModal, emptyCard, validateCard } from '../components/CardForm';
import ReviewForm from '../components/ReviewForm';
import { Stars } from '../components/Layout';

const steps = ['created', 'processing', 'shipped', 'delivered'];
const paymentStatus = { paid: 'платено', refunded: 'вратено', cancelled: 'откажано', pending: 'чека' };

function OrderReview({ item, review, onSaved }) {
  const [editing, setEditing] = useState(false);

  async function saved() {
    await onSaved();
    setEditing(false);
  }

  return (
    <article className="order-review">
      <h3><Link to={`/proizvod/${item.product_id}`}>{item.product_name}</Link></h3>
      {review && !editing ? (
        <>
          <Stars value={review.rating} />
          <p>{review.comment}</p>
          <button type="button" className="text-button" onClick={() => setEditing(true)}>Измени</button>
        </>
      ) : (
        <ReviewForm productId={item.product_id} existing={review} onSaved={saved} />
      )}
    </article>
  );
}

export default function Order() {
  const { id } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const [receiving, setReceiving] = useState(false);
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(location.state?.checkoutMessage || '');
  const requested = new URLSearchParams(location.search).get('request');
  const initialType = ['complaint', 'exchange'].includes(requested) ? requested : 'regular';
  const [requestType, setRequestType] = useState(initialType);
  const [requestText, setRequestText] = useState('');
  const [card, setCard] = useState(emptyCard);
  const [paying, setPaying] = useState(false);
  const [payBusy, setPayBusy] = useState(false);
  const loaded = Boolean(order);

  useEffect(() => {
    if (!loaded || initialType === 'regular') return;
    setRequestType(initialType);
    document.getElementById('order-request')?.scrollIntoView({ block: 'center' });
  }, [loaded, initialType]);

  function load() {
    return api(`/api/orders/${id}`).then((data) => setOrder(data.order));
  }

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('paid')) {
      api(`/api/orders/payments/confirm/${id}`, { method: 'POST' })
        .then((data) => {
          setOrder(data.order);
          if (data.order.payment_status === 'paid') setMessage('Плаќањето е успешно.');
        })
        .catch((err) => setError(err.message));
      return;
    }
    if (params.get('cancelled')) setError('Плаќањето е прекинато. Можете да го повторите.');
    load().catch((err) => setError(err.message));
  }, [id]);

  async function retryPayment() {
    setError('');
    try {
      const data = await api(`/api/orders/payments/retry/${id}`, { method: 'POST' });
      window.location.href = data.checkout.url;
    } catch (err) {
      setError(err.message);
    }
  }

  async function simulate(event) {
    event.preventDefault();
    const cardError = validateCard(card);
    setError(cardError);
    if (cardError) return;
    setPayBusy(true);
    try {
      const data = await api(`/api/orders/payments/simulate/${id}`, { method: 'POST' });
      setCard(emptyCard);
      setPaying(false);
      setOrder(data.order);
      setMessage('Плаќањето со картичка е потврдено во тест режим.');
    } catch (err) {
      setError(err.message);
    }
    setPayBusy(false);
  }

  async function receiveOrder() {
    setError('');
    setReceiving(true);
    try {
      const data = await api(`/api/orders/${id}/receive`, { method: 'POST' });
      setOrder(data.order);
      setMessage('Нарачката е прифатена.');
    } catch (err) {
      setError(err.message);
    }
    setReceiving(false);
  }

  async function sendRequest(event) {
    event.preventDefault();
    if (requestType === 'regular') return;
    setError('');
    try {
      await api(`/api/orders/${id}/requests`, {
        method: 'POST',
        body: { type: requestType, message: requestText },
      });
      setRequestText('');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (error && !order) return <p className="page-note error">{error}</p>;
  if (!order) return <p className="page-note">Се вчитува нарачката…</p>;

  const activeIndex = steps.indexOf(order.delivery_status);
  const reviewItems = [...new Map(order.items.filter((item) => item.product_id).map((item) => [item.product_id, item])).values()];

  return (
    <section className="wide">
      <p className="eyebrow">Нарачка</p>
      <h1>#{order.code}</h1>
      <p>{formatDate(order.created_at)} · {mkd(order.total)}</p>
      {message && <p className="ok">{message}</p>}
      {error && !paying && <p className="error">{error}</p>}

      {order.delivery_status === 'cancelled' ? <p className="error">Нарачката е откажана.</p> : (
        <ol className="tracker">
          {steps.map((step, index) => (
            <li key={step} className={index <= activeIndex ? 'done' : ''}>{deliveryLabel[step].split(' (')[0]}</li>
          ))}
        </ol>
      )}

      {order.delivery_status === 'shipped' && order.user_id === user?.id && (
        <div className="receive-box">
          <p>Нарачката е испратена. Кога ќе ја добиете, потврдете дека сте ја примиле.</p>
          <button type="button" className="button" disabled={receiving} onClick={receiveOrder}>
            {receiving ? 'Се обработува…' : 'Прифати нарачка'}
          </button>
        </div>
      )}

      <div className="facts">
        <p>Плаќање: {paymentLabel[order.payment_method]} · {paymentStatus[order.payment_status] || order.payment_status}</p>
        <p>Курир: {order.courier} · {order.tracking_code}</p>
        {order.shipping_date && ['shipped', 'delivered'].includes(order.delivery_status) && (
          <p>Испратена на: {formatDate(order.shipping_date)}</p>
        )}
        {order.delivery_status === 'delivered' && order.receipt_confirmed && (
          <p>Прифатена на: {formatDate(order.confirmation_date)}</p>
        )}
        <p>Достава: {order.address}, {order.city} · {order.phone}</p>
        <p>Меѓузбир {mkd(order.subtotal)} · попуст {mkd(order.discount)} · достава {mkd(order.shipping)}</p>
      </div>

      <ul className="plain-list">
        {order.items.map((item) => (
          <li key={item.id}>{item.product_name} · {item.color} · {item.size} × {item.quantity} <span>{mkd(item.subtotal)}</span></li>
        ))}
      </ul>

      {order.delivery_status === 'delivered' && order.user_id === user?.id && reviewItems.length > 0 && (
        <section className="order-reviews">
          <h2>Оценете ги производите</h2>
          <p className="hint">Нарачката пристигна. Оставете оценка и коментар за секој производ.</p>
          <div className="order-review-grid">
            {reviewItems.map((item) => (
              <OrderReview
                key={item.product_id}
                item={item}
                review={order.reviews?.find((review) => review.product_id === item.product_id)}
                onSaved={load}
              />
            ))}
          </div>
        </section>
      )}

      {order.payment_method === 'card' && order.payment_status === 'pending' && (
        order.stripe_enabled
          ? <button type="button" className="button" onClick={retryPayment}>Плати со Stripe</button>
          : (
            <>
              <button type="button" className="button" onClick={() => { setError(''); setPaying(true); }}>Плати {mkd(order.total)}</button>
              {paying && (
                <CardModal
                  card={card}
                  onChange={(next) => { setCard(next); setError(''); }}
                  error={error}
                  busy={payBusy}
                  amount={mkd(order.total)}
                  onSubmit={simulate}
                  onClose={() => { setPaying(false); setError(''); }}
                />
              )}
            </>
          )
      )}

      <h2 id="order-request">Тип на нарачка</h2>
      <form className="stack-form" onSubmit={sendRequest}>
        <label>
          Тип
          <select value={requestType} onChange={(event) => setRequestType(event.target.value)}>
            <option value="regular">Редовна нарачка</option>
            <option value="complaint">Рекламација</option>
            <option value="exchange">Замена на производ</option>
          </select>
        </label>
        {requestType !== 'regular' && (
          <>
            <label>
              Порака
              <textarea rows="3" value={requestText} onChange={(event) => setRequestText(event.target.value)} />
            </label>
            <button className="button ghost" type="submit">Испрати</button>
          </>
        )}
      </form>
      <ul className="plain-list">
        {order.requests.map((request) => (
          <li key={request.id}>{request.type === 'exchange' ? 'Замена' : 'Рекламација'}: {request.message}</li>
        ))}
      </ul>
      <p><Link to="/profil">Назад кон профилот</Link></p>
    </section>
  );
}
