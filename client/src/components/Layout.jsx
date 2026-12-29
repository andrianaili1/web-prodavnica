import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, useCart } from '../state';
import { mkd, salePrice } from '../format';

export default function Layout() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const isHome = location.pathname === '/';
  const isNew = location.pathname === '/katalog' && new URLSearchParams(location.search).get('collection') === 'new';

  function onSearch(event) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    navigate(`/katalog${params.toString() ? `?${params}` : ''}`);
  }

  return (
    <div className={isHome ? 'page page-home' : 'page'}>
      <header className="site-header">
        <Link to="/" className="logo" aria-label="VELA"><img src="/images/lien-logo.png" alt="" /></Link>
        <nav>
          <NavLink to="/" end>Дома</NavLink>
          <Link to="/katalog" className={location.pathname === '/katalog' && !isNew ? 'active' : ''}>Производи</Link>
          <NavLink to="/za-nas">За Нас</NavLink>
          <Link to="/katalog?collection=new" className={isNew ? 'active' : ''}>Нова Колекција</Link>
          <NavLink to="/forum">Форум</NavLink>
          {user?.role === 'admin' && <NavLink to="/admin">Админ</NavLink>}
        </nav>
        <div className="header-actions">
          <form className="search" onSubmit={onSearch} role="search">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Пребарај производи"
            />
            <button type="submit" aria-label="Пребарај">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
            </button>
          </form>
          <Link to="/kosnicka" className="icon-link" aria-label={`Кошничка ${count}`}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M2 3h3l2.5 12h11L21 7H6" /><circle cx="9" cy="19.5" r="1.5" /><circle cx="17" cy="19.5" r="1.5" /></svg>
            {count > 0 && <span className="badge">{count}</span>}
          </Link>
          <Link to={user ? '/profil' : '/najava'} className="icon-link" aria-label={user ? 'Профил' : 'Најава'} title={user ? user.name : 'Најава'}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="12" r="10" /><circle cx="12" cy="9.5" r="3.2" fill="currentColor" /><path d="M5.5 19.5c1.5-3.5 4-4.5 6.5-4.5s5 1 6.5 4.5" fill="currentColor" /></svg>
          </Link>
          {user && (
            <button type="button" className="text-button" onClick={async () => { navigate('/'); await logout(); }}>Одјава</button>
          )}
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <footer className="site-footer">
        <Link to="/" className="footer-logo" aria-label="VELA"><img src="/images/lien-logo.png" alt="" /></Link>
        <p className="footer-tagline">Облека за тренинг што ја бираш сама.</p>
        <div className="footer-content">
          <div className="footer-links">
            <Link to="/katalog">Производи</Link>
            <Link to="/za-nas">За Нас</Link>
            <Link to="/forum">Форум</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function Price({ price, promotion }) {
  if (!promotion || Number(promotion.discount_percentage) <= 0) {
    return <span className="price">{mkd(price)}</span>;
  }
  return (
    <span className="price">
      <s>{mkd(price)}</s>
      <b>{mkd(salePrice(price, promotion))}</b>
    </span>
  );
}

export function ProductCard({ product, promotion }) {
  return (
    <Link to={`/proizvod/${product.id}`} className="product-card">
      <div className="photo">
        {product.image ? <img src={product.image} alt={product.name} loading="lazy" /> : <div className="photo-fallback" />}
        {Number(product.available) <= 0 && <em>Нема залиха</em>}
      </div>
      <p className="eyebrow">{product.category_name}</p>
      <h3>{product.name}</h3>
      <RatingSummary rating={product.rating} count={product.review_count} />
      <Price price={product.price} promotion={promotion} />
      <span className="button small card-details">Детали</span>
    </Link>
  );
}

export function Stars({ value }) {
  const rating = Math.min(5, Math.max(0, Number(value) || 0));
  return (
    <span className="stars" role="img" aria-label={`${rating.toFixed(1)} од 5`}>
      <span aria-hidden="true">★★★★★</span>
      <span className="stars-fill" aria-hidden="true" style={{ width: `${rating * 20}%` }}>★★★★★</span>
    </span>
  );
}

export function RatingSummary({ rating, count }) {
  if (!Number(count)) return <span className="rating-summary">Нема оценки</span>;
  return (
    <span className="rating-summary">
      <Stars value={rating} /> {Number(rating).toFixed(1)} ({count})
    </span>
  );
}
