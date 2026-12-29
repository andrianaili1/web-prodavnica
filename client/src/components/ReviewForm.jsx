import { useState } from 'react';
import { api } from '../api';

export default function ReviewForm({ productId, existing, onSaved }) {
  const [rating, setRating] = useState(existing?.rating || 5);
  const [comment, setComment] = useState(existing?.comment || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api(`/api/products/${productId}/reviews`, { method: 'POST', body: { rating, comment } });
      await onSaved();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="stack-form review-form">
      <div>
        <p className="option-label">Оценка</p>
        <div className="star-picker" role="radiogroup" aria-label="Оценка">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={rating === value}
              aria-label={`${value} од 5`}
              className={value <= rating ? 'on' : ''}
              onClick={() => setRating(value)}
            >
              ★
            </button>
          ))}
          <span>{rating} од 5</span>
        </div>
      </div>
      <label>
        Коментар
        <textarea
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          rows="3"
          maxLength="1000"
          placeholder="Како ви се допаѓа производот?"
          required
        />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="button small" type="submit" disabled={busy}>
        {busy ? 'Се зачувува…' : existing ? 'Зачувај промени' : 'Објави'}
      </button>
    </form>
  );
}
