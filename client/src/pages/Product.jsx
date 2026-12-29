import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api';
import { formatDate, swatches } from '../format';
import { useAuth, useCart } from '../state';
import { Price, RatingSummary, Stars } from '../components/Layout';
import ReviewForm from '../components/ReviewForm';

export default function Product() {
  const { id } = useParams();
  const { user } = useAuth();
  const { addItem } = useCart();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [color, setColor] = useState('');
  const [size, setSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [photo, setPhoto] = useState(0);
  const [reviewSaved, setReviewSaved] = useState(false);
  const [eligibility, setEligibility] = useState(null);

  function load(reset = false) {
    return api(`/api/products/${id}`).then((payload) => {
      setData(payload);
      if (!reset) return;
      const first = payload.variants.find((item) => item.available > 0) || payload.variants[0];
      setColor(first?.color || '');
      setSize(first?.size || '');
      setPhoto(0);
      setQuantity(1);
      setNotice('');
    });
  }

  useEffect(() => {
    setError('');
    setData(null);
    setReviewSaved(false);
    load(true).catch((err) => setError(err.message));
  }, [id]);

  useEffect(() => {
    setEligibility(null);
    if (!user) return undefined;
    let active = true;
    api(`/api/products/${id}/reviews/eligibility`)
      .then((payload) => { if (active) setEligibility(payload.canReview); })
      .catch(() => { if (active) setEligibility(false); });
    return () => { active = false; };
  }, [id, user]);

  const colors = useMemo(() => [...new Set(data?.variants.map((variant) => variant.color) || [])], [data]);
  const sizes = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.variants.filter((variant) => variant.color === color).map((variant) => variant.size))];
  }, [data, color]);
  const variant = data?.variants.find((item) => item.color === color && item.size === size);
  const available = Number(variant?.available ?? 0);

  async function addToCart() {
    setNotice('');
    setError('');
    if (!variant) return;
    try {
      await addItem({
        variant_id: variant.id,
        name: data.product.name,
        price: data.product.price,
        image: data.product.image,
        size: variant.size,
        color: variant.color,
        product_id: data.product.id,
        available,
      }, quantity);
      setNotice('Додадено во кошничката.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function reserve() {
    setNotice('');
    setError('');
    try {
      await api('/api/reservations', {
        method: 'POST',
        body: { variantId: variant.id, quantity },
      });
      setNotice('Резервирано 24 часа. Залихата е задржана за тебе.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function reviewDone() {
    await load();
    setReviewSaved(true);
  }

  if (error && !data) return <p className="page-note error">{error}</p>;
  if (!data) return <p className="page-note">Се вчитува производот…</p>;

  const images = data.images.length ? data.images : [{ url: data.product.image }];
  const average = data.reviews.length
    ? data.reviews.reduce((sum, review) => sum + Number(review.rating), 0) / data.reviews.length
    : 0;
  const ownReview = user && data.reviews.find((review) => review.user_id === user.id);

  return (
    <article className="product-page">
      <div className="gallery">
        {images[photo]?.url && <img src={images[photo].url} alt={data.product.name} />}
        {images.length > 1 && (
          <div className="thumbs">
            {images.map((image, index) => (
              <button key={image.id || image.url} type="button" aria-label={`Фотографија ${index + 1}`} className={index === photo ? 'on' : ''} onClick={() => setPhoto(index)}>
                <img src={image.url} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        )}
        <Price price={data.product.price} promotion={data.promotion} />
      </div>
      <div className="product-info">
        <div className="product-intro">
          <p className="eyebrow">{data.product.category_name}</p>
          <h1>{data.product.name}</h1>
          <a className="rating-link" href="#reviews"><RatingSummary rating={average} count={data.reviews.length} /></a>
          <p className="lede">{data.product.description}</p>
          {data.promotion && Number(data.promotion.discount_percentage) > 0 && (
            <p className="product-promo">
              {data.promotion.title}: {Number(data.promotion.discount_percentage)}% попуст
              {data.promotion.free_shipping && ' и бесплатна достава'}. Попустот се пресметува автоматски во кошничката.
            </p>
          )}
        </div>

        <p className="option-label">Големина</p>
        <div className="size-row" role="group" aria-label="Големина">
          {sizes.map((item) => {
            const match = data.variants.find((variantItem) => variantItem.color === color && variantItem.size === item);
            const closed = Number(match?.available) <= 0;
            return (
              <button
                key={item}
                type="button"
                disabled={closed}
                className={item === size ? 'on' : ''}
                aria-pressed={item === size}
                onClick={() => { setSize(item); setQuantity(1); }}
              >
                {item}
              </button>
            );
          })}
        </div>
        <p className="option-label">Боја</p>
        <div className="swatch-row" role="group" aria-label="Боја">
          {colors.map((item) => (
            <button
              key={item}
              type="button"
              className={item === color ? 'swatch on' : 'swatch'}
              aria-pressed={item === color}
              onClick={() => {
                setColor(item);
                setQuantity(1);
                const nextSizes = data.variants.filter((variantItem) => variantItem.color === item);
                if (!nextSizes.some((variantItem) => variantItem.size === size && variantItem.available > 0)) {
                  setSize((nextSizes.find((variantItem) => variantItem.available > 0) || nextSizes[0])?.size || '');
                }
              }}
            >
              <span style={{ background: swatches[item] || '#ccc' }} />
              {item}
            </button>
          ))}
        </div>
        <p className="stock-line">{available > 0 ? `Достапни: ${available}` : 'Нема залиха за оваа комбинација.'}</p>

        <div className="buy-row product-buy">
          <input
            type="number"
            min="1"
            max={Math.max(available, 1)}
            value={quantity}
            aria-label="Количина"
            onChange={(event) => setQuantity(Math.min(Math.max(available, 1), Math.max(1, Math.floor(Number(event.target.value)) || 1)))}
          />
          <button type="button" className="button ghost" disabled={!user || available < 1} onClick={reserve}>
            Резервирај 24ч
          </button>
          <button type="button" className="button add-to-cart" disabled={available < 1} onClick={addToCart}>Додај во кошничка</button>
        </div>
        {!user && <p className="hint">Резервацијата е достапна по најава. Кошничката можеш да ја полниш и како посетител.</p>}
        {notice && <p className="ok">{notice}</p>}
        {error && <p className="error">{error}</p>}
      </div>

        <section className="review-block" id="reviews">
          <h2>Оценки и коментари</h2>
          {data.reviews.length === 0 ? <p>Сè уште нема оценки.</p> : (
            <p><RatingSummary rating={average} count={data.reviews.length} /></p>
          )}
          {data.reviews.map((review) => (
            <blockquote key={review.id}>
              <Stars value={review.rating} />
              <p>{review.comment}</p>
              <footer>{review.author} · {formatDate(review.created_at)}</footer>
            </blockquote>
          ))}
          {user && eligibility && (
            <>
              <h3>{ownReview ? 'Вашата оценка' : 'Остави оценка и коментар'}</h3>
              {reviewSaved && <p className="ok">Оценката е зачувана.</p>}
              <ReviewForm key={`${id}-${user.id}`} productId={id} existing={ownReview} onSaved={reviewDone} />
            </>
          )}
        </section>
    </article>
  );
}
