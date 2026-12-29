import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Price, Stars } from '../components/Layout';

const SLIDES = [
  { image: '/images/ruched.jpg', name: 'Спортски топ Ruched' },
  { image: '/images/moka.jpg', name: 'Комплет за пилатес' },
  { image: '/images/bordo.jpg', name: 'Комплет City' },
  { image: '/images/chocolate.jpg', name: 'Комплет за пилатес' },
  { image: '/images/shorts.jpg', name: 'Шорц Seamless' },
  { image: '/images/flare.jpg', name: 'Ѕвончести хеланки Form' },
  { image: '/images/yoga.jpg', name: 'Топ со средна потпора' },
  { image: '/images/street.jpg', name: 'Хеланки со џеб' },
  { image: '/images/graphite.jpg', name: 'Хеланки Slim Flex' },
];

function Carousel({ products, promotion }) {
  const track = useRef(null);
  const known = new Set(SLIDES.map((slide) => slide.name));
  const slides = [
    ...SLIDES.map((slide) => ({ image: slide.image, product: products.find((p) => p.name === slide.name) }))
      .filter((slide) => slide.product),
    ...products.filter((p) => p.image && !known.has(p.name)).map((p) => ({ image: p.image, product: p })),
  ];

  function move(direction) {
    const el = track.current;
    if (!el) return;
    const step = (el.firstElementChild?.offsetWidth || 240) + 8;
    const max = el.scrollWidth - el.clientWidth;
    let next = el.scrollLeft + direction * step * 2;
    if (direction > 0 && el.scrollLeft >= max - 4) next = 0;
    if (direction < 0 && el.scrollLeft <= 4) next = max;
    el.scrollTo({ left: next, behavior: 'smooth' });
  }

  return (
    <div className="carousel">
      <button type="button" className="carousel-arrow left" onClick={() => move(-1)} aria-label="Претходни производи">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m15 5-7 7 7 7" /></svg>
      </button>
      <div className="carousel-track" ref={track}>
        {slides.map(({ image, product }) => (
          <Link key={`${product.id}-${image}`} to={`/proizvod/${product.id}`} className="slide">
            <img src={image} alt={product.name} />
            <span className="slide-info">
              <strong>{product.name}</strong>
              <Price price={product.price} promotion={promotion} />
            </span>
          </Link>
        ))}
      </div>
      <button type="button" className="carousel-arrow right" onClick={() => move(1)} aria-label="Следни производи">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m9 5 7 7-7 7" /></svg>
      </button>
    </div>
  );
}

export default function Home() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/home').then(setData).catch((err) => setError(err.message));
  }, []);

  if (error) return <p className="page-note error">{error}</p>;
  if (!data) return <p className="page-note">Се отвора продавницата…</p>;

  return (
    <>
      <section className="home-hero">
        <h1 className="sr-only">VELA — спортска облека</h1>
        <Carousel products={data.products} promotion={data.promotion} />
        <Link className="button home-cta" to="/katalog">ПРОИЗВОДИ</Link>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Категории</h2>
          {data.promotion && (
            <p className="promo-pill">
              {data.promotion.title}: −{Number(data.promotion.discount_percentage)}%
              {data.promotion.free_shipping ? ' и бесплатна достава' : ''}
            </p>
          )}
        </div>
        <div className="category-row">
          {data.categories.map((category) => (
            <Link key={category.id} to={`/katalog?category=${category.slug}`}>{category.name}</Link>
          ))}
        </div>
      </section>

      <section className="section reviews-band">
        <div className="section-head">
          <h2>Импресии</h2>
          <Link to="/forum">Форум за совети</Link>
        </div>
        <div className="review-grid">
          {data.reviews.map((review) => (
            <blockquote key={review.id}>
              <Stars value={review.rating} />
              <p>{review.comment}</p>
              <footer>{review.author} · {review.product_name}</footer>
            </blockquote>
          ))}
        </div>
      </section>
    </>
  );
}
