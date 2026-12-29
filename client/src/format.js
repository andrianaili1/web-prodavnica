export function mkd(value) {
  const amount = Math.round(Number(value) || 0);
  return `${amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} ден`;
}

export function salePrice(price, promotion) {
  const base = Number(price) || 0;
  if (!promotion) return base;
  return base * (1 - Number(promotion.discount_percentage) / 100);
}

export function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  const pad = (number) => String(number).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

export const deliveryLabel = {
  created: 'Креирана нарачка (не е започнат процесот на обработка)',
  processing: 'Во обработка',
  shipped: 'Испратена',
  delivered: 'Доставена',
  cancelled: 'Откажана',
};

export const forumCategories = {
  general: 'Општо',
  sizes: 'Големини',
  training: 'Тренинг',
  care: 'Одржување',
  style: 'Стил',
};

export const paymentLabel = {
  cash: 'Готовина',
  card: 'Картичка',
};

export const swatches = {
  Мока: '#8d5b45',
  Црна: '#1c1917',
  Бела: '#f7f4ef',
  Графит: '#5d646c',
  Каки: '#8d8668',
  Чоколадо: '#5c3b2e',
  Слива: '#5a3a4a',
  Бордо: '#6d2433',
};
