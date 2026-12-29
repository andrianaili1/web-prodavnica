import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { deliveryLabel, formatDate, mkd, paymentLabel } from '../format';
import { useAuth } from '../state';

export default function Account() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [error, setError] = useState('');
  const [receivingId, setReceivingId] = useState(null);

  function load() {
    return Promise.all([api('/api/orders'), api('/api/reservations')]).then(([orderData, reservationData]) => {
      setOrders(orderData.orders);
      setReservations(reservationData.reservations);
    });
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  async function receiveOrder(id) {
    setError('');
    setReceivingId(id);
    try {
      await api(`/api/orders/${id}/receive`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(err.message);
    }
    setReceivingId(null);
  }

  async function cancelReservation(id) {
    try {
      await api(`/api/reservations/${id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="wide">
      <h1>Профил</h1>
      <p className="lede">{user.name} · {user.email} · {user.role === 'admin' ? 'администратор' : 'купувач'}</p>
      {error && <p className="error">{error}</p>}

      <h2>Следење на нарачки</h2>
      {orders.length === 0 ? <p>Сè уште нема нарачки.</p> : (
        <div className="order-table">
          <div className="order-head" aria-hidden="true">
            <span>Шифра</span><span>Вкупно</span><span>Датум</span><span>Информации</span><span>Статус</span><span />
          </div>
          {orders.map((order) => (
            <div className="order-item" key={order.id}>
              <Link to={`/naracka/${order.id}`} className="order-photo" tabIndex={-1} aria-hidden="true">
                {order.image && <img src={order.image} alt="" loading="lazy" />}
              </Link>
              <div className="order-row">
                <strong data-label="Шифра">#{order.code}</strong>
                <span data-label="Вкупно">{mkd(order.total)}</span>
                <span>Датум на нарачка:<br /><b>{formatDate(order.created_at)}</b></span>
                <span className="order-info">
                  <span>Метод за плаќање:<br /><b>{paymentLabel[order.payment_method] || order.payment_method}</b></span>
                  <span>Курирска служба:<br /><b>{order.courier}</b></span>
                </span>
                <span data-label="Статус">
                  {deliveryLabel[order.delivery_status] || order.delivery_status}
                  {order.delivery_status === 'shipped' && (
                    <>
                      <br />
                      <button type="button" className="button small" disabled={receivingId !== null} onClick={() => receiveOrder(order.id)}>
                        {receivingId === order.id ? 'Се обработува…' : 'Прифати нарачка'}
                      </button>
                    </>
                  )}
                </span>
                <span className="order-actions">
                  <Link to={`/naracka/${order.id}`}>{order.delivery_status === 'delivered' ? 'Приказ и оценка на производи' : 'Приказ на нарачка'}</Link>
                  <Link to={`/naracka/${order.id}?request=complaint`}>Рекламација</Link>
                  <Link to={`/naracka/${order.id}?request=exchange`}>Замена на производот</Link>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      <h2>Резервации</h2>
      {reservations.filter((item) => item.status === 'active').length === 0 && <p>Нема активни резервации.</p>}
      <ul className="plain-list">
        {reservations.filter((item) => item.status === 'active').map((item) => (
          <li key={item.id}>
            <Link to={`/proizvod/${item.product_id}`}>{item.product_name}</Link> · {item.color} · {item.size} × {item.quantity}
            <span> до {formatDate(item.expires_at)}</span>
            <button type="button" className="text-button" onClick={() => cancelReservation(item.id)}>Откажи</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
