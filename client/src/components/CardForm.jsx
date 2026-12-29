import { useEffect, useRef } from 'react';

export const emptyCard = { number: '', month: '', year: '', cvv: '', holder: '' };

const digits = (value) => value.replace(/\D/g, '');

export function cardBrand(number) {
  const value = digits(number);
  if (/^4/.test(value)) return 'VISA';
  if (/^(5[1-5]|2[2-7])/.test(value)) return 'Mastercard';
  if (/^3[47]/.test(value)) return 'American Express';
  if (/^(6011|65)/.test(value)) return 'Discover';
  if (/^35/.test(value)) return 'JCB';
  return '';
}

const brands = [
  ['VISA', 'visa', 'VISA'],
  ['Mastercard', 'mastercard', ''],
  ['American Express', 'amex', 'AMEX'],
  ['Discover', 'discover', 'DISCOVER'],
  ['JCB', 'jcb', 'JCB'],
];

function luhn(value) {
  let sum = 0;
  for (let i = 0; i < value.length; i += 1) {
    let digit = Number(value[value.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

const cardLength = (number) => (cardBrand(number) === 'American Express' ? 15 : 16);
const cvvLength = (number) => (cardBrand(number) === 'American Express' ? 4 : 3);

function formatNumber(value) {
  const number = digits(value);
  return number.slice(0, cardLength(number)).replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function validateCard(card) {
  const number = digits(card.number);
  const length = cardLength(number);
  if (number.length !== length) return `Бројот на картичката треба да има ${length} цифри.`;
  if (!luhn(number)) return 'Бројот на картичката не е валиден.';
  if (!card.month || !card.year) return 'Изберете датум на истекување.';
  const expiry = new Date(Number(card.year), Number(card.month), 1);
  if (expiry <= new Date()) return 'Картичката е истечена.';
  const cvvDigits = cvvLength(number);
  if (card.cvv.length !== cvvDigits) return `CVV треба да има ${cvvDigits} цифри.`;
  if (card.holder.trim().length < 2) return 'Внесете го името на сопственикот на картичката.';
  if (number === '4000000000000002') return 'Картичката е одбиена. Обидете се со друга картичка.';
  return '';
}

export default function CardForm({ card, onChange }) {
  const brand = cardBrand(card.number);
  const year = new Date().getFullYear();
  const set = (key, value) => onChange({ ...card, [key]: value });
  const fillTestCard = () => onChange({
    number: '4242 4242 4242 4242',
    month: '12',
    year: String(year + 3),
    cvv: '123',
    holder: card.holder || 'TEST USER',
  });

  const number = digits(card.number);
  const numberValid = number.length === cardLength(number) && luhn(number);

  return (
    <div className="card-form">
      <div className={brand ? 'card-brands has-brand' : 'card-brands'}>
        {brands.map(([name, style, text]) => (
          <span key={name} className={`brand-${style}${brand === name ? ' on' : ''}`} role="img" aria-label={name} title={name}>{text}</span>
        ))}
      </div>
      <label>
        Број на картичка
        <span className="card-input with-icon">
          <svg className="card-icon-left" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20M6 15h4" /></svg>
          <input
            inputMode="numeric"
            autoComplete="off"
            placeholder="Број на картичка"
            value={card.number}
            onChange={(event) => set('number', formatNumber(event.target.value))}
            required
          />
          {numberValid && (
            <svg className="card-icon-right valid" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" /><path d="m8.5 12 2.5 2.5 4.5-5" fill="none" stroke="#fff" strokeWidth="2" /></svg>
          )}
        </span>
      </label>
      <div className="card-row">
        <div className="card-expiry">
          <span className="card-label">Датум на истекување</span>
          <div>
            <select aria-label="Месец" value={card.month} onChange={(event) => set('month', event.target.value)} required>
              <option value="">Месец</option>
              {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => <option key={m}>{m}</option>)}
            </select>
            <select aria-label="Година" value={card.year} onChange={(event) => set('year', event.target.value)} required>
              <option value="">Година</option>
              {Array.from({ length: 12 }, (_, i) => String(year + i)).map((y) => <option key={y}>{y}</option>)}
            </select>
          </div>
        </div>
        <label>
          <span>CVV <span className="card-help" title="Троцифрениот код на задната страна од картичката (четири цифри за American Express).">?</span></span>
          <span className="card-input">
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              aria-label="CVV"
              placeholder={`${cvvLength(card.number)} цифри`}
              value={card.cvv}
              onChange={(event) => set('cvv', digits(event.target.value).slice(0, cvvLength(card.number)))}
              required
            />
            <svg className="card-icon-right" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M7 10V8a5 5 0 0 1 10 0v2h1.5A1.5 1.5 0 0 1 20 11.5v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5v-8A1.5 1.5 0 0 1 5.5 10zm2 0h6V8a3 3 0 0 0-6 0z" /></svg>
          </span>
        </label>
      </div>
      <label>
        Име на картичката
        <input autoComplete="off" placeholder="Име и презиме" value={card.holder} onChange={(event) => set('holder', event.target.value)} required />
      </label>
      <div className="card-test-row">
        <p className="hint">Тест режим: податоците од картичката не се испраќаат и не се чуваат.</p>
        <button type="button" className="card-test" onClick={fillTestCard}>Пополни тест картичка</button>
      </div>
    </div>
  );
}

export function CardModal({ card, onChange, error, busy, amount, onSubmit, onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="card-modal"
      aria-labelledby="card-modal-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      onClick={(event) => { if (event.target === ref.current && !busy) onClose(); }}
    >
      <form onSubmit={onSubmit}>
        <button type="button" className="modal-close" aria-label="Затвори" disabled={busy} onClick={onClose}>×</button>
        <h2 id="card-modal-title">Внесете податоци за картичка</h2>
        <CardForm card={card} onChange={onChange} />
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="button modal-pay" disabled={busy}>
          {busy ? 'Се обработува…' : `Плати ${amount}`}
        </button>
      </form>
    </dialog>
  );
}
