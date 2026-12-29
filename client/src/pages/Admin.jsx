import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { deliveryLabel, formatDate, mkd } from '../format';
import { useAuth } from '../state';

const today = new Date().toISOString().slice(0, 10);
const inMonth = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const emptyProduct = {
  name: '', description: '', price: '', categoryId: '', image: '', size: 'M', color: 'Црна', stock: 5, sku: '',
};

export default function Admin() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [categories, setCategories] = useState([]);
  const [promotions, setPromotions] = useState([]);
  const [users, setUsers] = useState([]);
  const [requests, setRequests] = useState([]);
  const [openProduct, setOpenProduct] = useState(null);
  const [variants, setVariants] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [shippingId, setShippingId] = useState(null);
  const [productForm, setProductForm] = useState(emptyProduct);
  const [promoForm, setPromoForm] = useState({
    title: '', startDate: today, endDate: inMonth, discountPercentage: 10, freeShipping: true,
  });

  async function load() {
    const [summaryData, productData, orderData, filterData, promoData, userData, requestData] = await Promise.all([
      api('/api/admin/summary'),
      api('/api/admin/products'),
      api('/api/admin/orders'),
      api('/api/filters'),
      api('/api/admin/promotions'),
      api('/api/admin/users'),
      api('/api/admin/requests'),
    ]);
    setSummary(summaryData);
    setProducts(productData.products);
    setOrders(orderData.orders);
    setCategories(filterData.categories);
    setPromotions(promoData.promotions);
    setUsers(userData.users);
    setRequests(requestData.requests);
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  async function run(action, message = 'Зачувано.') {
    setError('');
    setNotice('');
    try {
      await action();
      await load();
      setNotice(message);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  }

  const send = (path, method, body) => () => api(path, { method, body });

  async function createProduct(event) {
    event.preventDefault();
    const ok = await run(send('/api/admin/products', 'POST', {
      name: productForm.name,
      description: productForm.description,
      price: Number(productForm.price),
      categoryId: Number(productForm.categoryId),
      image: productForm.image,
      variants: [{
        size: productForm.size,
        color: productForm.color,
        stock: Number(productForm.stock),
        sku: productForm.sku || undefined,
      }],
    }), 'Производот е додаден.');
    if (ok) setProductForm(emptyProduct);
  }

  function uploadImage(productId, file) {
    const body = new FormData();
    body.append('image', file);
    run(send(`/api/admin/products/${productId}/images`, 'POST', body), 'Фотографијата е прикачена.');
  }

  async function loadVariants(productId) {
    const data = await api(`/api/admin/products/${productId}/variants`);
    setVariants(data.variants);
  }

  async function toggleVariants(productId) {
    if (openProduct === productId) {
      setOpenProduct(null);
      return;
    }
    setOpenProduct(productId);
    setVariants([]);
    await loadVariants(productId).catch((err) => setError(err.message));
  }

  async function saveStock(variant) {
    const ok = await run(send(`/api/admin/variants/${variant.id}`, 'PATCH', { stock: Number(variant.stock) }), 'Залихата е ажурирана.');
    if (!ok) await loadVariants(openProduct);
  }

  function editPrice(product) {
    const value = window.prompt('Нова цена (ден)', Number(product.price));
    if (value === null || value === '') return;
    run(send(`/api/admin/products/${product.id}`, 'PATCH', { price: Number(value) }), 'Цената е променета.');
  }

  async function shipOrder(order) {
    setShippingId(order.id);
    await run(send(`/api/admin/orders/${order.id}`, 'PATCH', { deliveryStatus: 'shipped' }), `Нарачката #${order.code} е испратена.`);
    setShippingId(null);
  }

  function refund(orderId) {
    if (!window.confirm('Да се откаже нарачката и да се врати залихата?')) return;
    run(send(`/api/orders/${orderId}/refund`, 'POST'), 'Нарачката е откажана и залихата е вратена.');
  }

  async function createPromo(event) {
    event.preventDefault();
    const ok = await run(send('/api/admin/promotions', 'POST', promoForm), 'Промоцијата е додадена.');
    if (ok) setPromoForm({ ...promoForm, title: '' });
  }

  const field = (key) => ({
    value: productForm[key],
    onChange: (event) => setProductForm({ ...productForm, [key]: event.target.value }),
  });

  return (
    <section className="wide">
      <h1>Администрација</h1>
      {(error || notice) && (
        <p className={`toast ${error ? 'error' : 'ok'}`} role="status">{error || notice}</p>
      )}
      {summary && (
        <div className="stats">
          <article><b>{summary.orders}</b><span>нарачки</span></article>
          <article><b>{mkd(summary.revenue)}</b><span>промет</span></article>
          <article><b>{summary.products}</b><span>производи</span></article>
          <article><b>{summary.openRequests}</b><span>отворени барања</span></article>
        </div>
      )}

      <h2>Нарачки и достава</h2>
      {orders.length === 0 && <p className="hint">Сè уште нема нарачки.</p>}
      <ul className="plain-list">
        {orders.map((order) => (
          <li key={order.id}>
            <Link to={`/naracka/${order.id}`}>#{order.code}</Link>
            {order.customer} · {mkd(order.total)} · {order.city}
            {order.status === 'cancelled' ? <em>Откажана</em> : (
              <select
                value={order.delivery_status}
                onChange={(event) => run(send(`/api/admin/orders/${order.id}`, 'PATCH', { deliveryStatus: event.target.value }), 'Статусот е променет.')}
              >
                {['created', 'processing', 'shipped', 'delivered'].map((value) => (
                  <option key={value} value={value}>{deliveryLabel[value].split(' (')[0]}</option>
                ))}
              </select>
            )}
            {order.status !== 'cancelled' && ['created', 'processing'].includes(order.delivery_status) && (
              order.payment_method === 'card' && order.payment_status !== 'paid' ? (
                <em>Чека плаќање</em>
              ) : (
                <button type="button" className="button small" disabled={shippingId !== null} onClick={() => shipOrder(order)}>
                  {shippingId === order.id ? 'Се испраќа…' : 'Испрати нарачка'}
                </button>
              )
            )}
            {order.status !== 'cancelled' && order.status !== 'delivered' && (
              <button type="button" className="text-button" onClick={() => refund(order.id)}>Откажи и врати залиха</button>
            )}
          </li>
        ))}
      </ul>

      {requests.length > 0 && (
        <>
          <h2>Рекламации и замени</h2>
          <ul className="plain-list">
            {requests.map((request) => (
              <li key={request.id}>
                #{request.code} · {request.customer} · {request.type === 'exchange' ? 'Замена' : 'Рекламација'}: {request.message}
                {request.status === 'open'
                  ? <button type="button" className="text-button" onClick={() => run(send(`/api/admin/requests/${request.id}`, 'PATCH'))}>Затвори</button>
                  : <em>затворено</em>}
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>Производи и залиха</h2>
      <ul className="plain-list">
        {products.map((product) => (
          <li key={product.id}>
            <strong>{product.name}</strong> {product.category_name} · {mkd(product.price)} · залиха {product.stock}
            {!product.active && <em>скриен</em>}
            <button type="button" className="text-button" onClick={() => toggleVariants(product.id)}>Залиха</button>
            <button type="button" className="text-button" onClick={() => editPrice(product)}>Цена</button>
            <button type="button" className="text-button" onClick={() => run(send(`/api/admin/products/${product.id}`, 'PATCH', { active: !product.active }))}>
              {product.active ? 'Скриј' : 'Прикажи'}
            </button>
            <label className="inline-file">
              Фото
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => event.target.files?.[0] && uploadImage(product.id, event.target.files[0])} />
            </label>
            {openProduct === product.id && (
              <div className="variant-grid">
                {variants.map((variant) => (
                  <div key={variant.id}>
                    <span>{variant.color} · {variant.size}</span>
                    <small>{variant.sku} · резервирано {variant.reserved}</small>
                    <input
                      type="number"
                      min="0"
                      value={variant.stock}
                      onChange={(event) => setVariants(variants.map((item) => (item.id === variant.id ? { ...item, stock: event.target.value } : item)))}
                    />
                    <button type="button" className="text-button" onClick={() => saveStock(variant)}>Зачувај</button>
                  </div>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>

      <h2>Ниска залиха</h2>
      <ul className="plain-list">
        {summary?.lowStock.map((item) => (
          <li key={item.sku}>{item.name} · {item.color} · {item.size} · {item.sku} · залиха {item.stock} / резервирано {item.reserved}</li>
        ))}
      </ul>

      <h2>Нов производ</h2>
      <form className="stack-form grid-form" onSubmit={createProduct}>
        <label>Име<input {...field('name')} required /></label>
        <label>Цена<input type="number" min="0" {...field('price')} required /></label>
        <label>Категорија
          <select {...field('categoryId')} required>
            <option value="">Избери</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <label>Слика URL<input {...field('image')} /></label>
        <label>Големина<input {...field('size')} required /></label>
        <label>Боја<input {...field('color')} required /></label>
        <label>Залиха<input type="number" min="0" {...field('stock')} required /></label>
        <label>SKU<input {...field('sku')} placeholder="автоматски ако е празно" /></label>
        <label className="span-2">Опис<textarea rows="3" {...field('description')} /></label>
        <button className="button" type="submit">Зачувај производ</button>
      </form>

      <h2>Промоции</h2>
      <ul className="plain-list">
        {promotions.map((promo) => (
          <li key={promo.id}>
            {promo.title} · −{Number(promo.discount_percentage)}% · {promo.free_shipping ? 'бесплатна достава' : 'редовна достава'} · {formatDate(promo.start_date)} – {formatDate(promo.end_date)}
            <button type="button" className="text-button" onClick={() => run(send(`/api/admin/promotions/${promo.id}`, 'PATCH', { active: !promo.active }))}>
              {promo.active ? 'Исклучи' : 'Вклучи'}
            </button>
          </li>
        ))}
      </ul>
      <form className="stack-form grid-form" onSubmit={createPromo}>
        <label>Назив<input value={promoForm.title} onChange={(event) => setPromoForm({ ...promoForm, title: event.target.value })} required /></label>
        <label>Попуст %<input type="number" min="0" max="100" value={promoForm.discountPercentage} onChange={(event) => setPromoForm({ ...promoForm, discountPercentage: Number(event.target.value) })} /></label>
        <label>Од<input type="date" value={promoForm.startDate} onChange={(event) => setPromoForm({ ...promoForm, startDate: event.target.value })} /></label>
        <label>До<input type="date" value={promoForm.endDate} onChange={(event) => setPromoForm({ ...promoForm, endDate: event.target.value })} /></label>
        <label className="radio"><input type="checkbox" checked={promoForm.freeShipping} onChange={(event) => setPromoForm({ ...promoForm, freeShipping: event.target.checked })} /> Бесплатна достава</label>
        <button className="button" type="submit">Додај промоција</button>
      </form>

      <h2>Корисници</h2>
      <ul className="plain-list">
        {users.map((item) => (
          <li key={item.id}>
            {item.name} · @{item.username} · {item.email}
            {item.id === user.id ? <em>вие</em> : (
              <>
                <select value={item.role} onChange={(event) => run(send(`/api/admin/users/${item.id}`, 'PATCH', { role: event.target.value }))}>
                  <option value="customer">Купувач</option>
                  <option value="admin">Администратор</option>
                </select>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => run(send(`/api/admin/users/${item.id}`, 'PATCH', { status: item.status === 'active' ? 'blocked' : 'active' }))}
                >
                  {item.status === 'active' ? 'Блокирај' : 'Одблокирај'}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
