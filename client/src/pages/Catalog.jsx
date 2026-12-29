import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { ProductCard } from '../components/Layout';

const emptyFilters = { categories: [], sizes: [], colors: [] };

export default function Catalog() {
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState(emptyFilters);
  const [products, setProducts] = useState([]);
  const [promotion, setPromotion] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = ['category', 'size', 'color', 'minPrice', 'maxPrice'].filter((key) => params.get(key)).length;

  const query = params.toString();

  useEffect(() => {
    api('/api/filters').then(setFilters).catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    let ignore = false;
    setError('');
    setLoading(true);
    api(`/api/products?${query}`)
      .then((data) => {
        if (ignore) return;
        setProducts(data.products);
        setPromotion(data.promotion);
      })
      .catch((err) => !ignore && setError(err.message))
      .finally(() => !ignore && setLoading(false));
    return () => {
      ignore = true;
    };
  }, [query]);

  function setFilter(key, value) {
    const next = new URLSearchParams(params);
    if (!value) next.delete(key);
    else next.set(key, value);
    setParams(next);
  }

  return (
    <div className={filtersOpen ? 'catalog' : 'catalog filters-closed'}>
      <div className="catalog-head">
        <h1>{params.get('collection') === 'new' ? 'Нова Колекција' : 'Производи'}</h1>
        <button
          type="button"
          className="button ghost filter-toggle"
          aria-expanded={filtersOpen}
          aria-controls="catalog-filters"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          {filtersOpen ? 'Скриј филтри' : 'Прикажи филтри'}
          {activeFilters > 0 && ` (${activeFilters})`}
        </button>
      </div>
      <aside id="catalog-filters" hidden={!filtersOpen}>
        <label>
          Категорија
          <select value={params.get('category') || ''} onChange={(event) => setFilter('category', event.target.value)}>
            <option value="">Сите</option>
            {filters.categories.map((category) => (
              <option key={category.id} value={category.slug}>{category.name}</option>
            ))}
          </select>
        </label>
        <label>
          Големина
          <select value={params.get('size') || ''} onChange={(event) => setFilter('size', event.target.value)}>
            <option value="">Сите</option>
            {filters.sizes.map((size) => <option key={size}>{size}</option>)}
          </select>
        </label>
        <label>
          Боја
          <select value={params.get('color') || ''} onChange={(event) => setFilter('color', event.target.value)}>
            <option value="">Сите</option>
            {filters.colors.map((color) => <option key={color}>{color}</option>)}
          </select>
        </label>
        <label>
          Цена од
          <input
            type="number"
            min="0"
            value={params.get('minPrice') || ''}
            onChange={(event) => setFilter('minPrice', event.target.value)}
          />
        </label>
        <label>
          Цена до
          <input
            type="number"
            min="0"
            value={params.get('maxPrice') || ''}
            onChange={(event) => setFilter('maxPrice', event.target.value)}
          />
        </label>
        <label>
          Подреди
          <select value={params.get('sort') || 'new'} onChange={(event) => setFilter('sort', event.target.value)}>
            <option value="new">Најнови</option>
            <option value="price_asc">Цена, растечки</option>
            <option value="price_desc">Цена, опаѓачки</option>
            <option value="name">Име</option>
          </select>
        </label>
        <button type="button" className="text-button" onClick={() => setParams(new URLSearchParams())}>
          Исчисти филтри
        </button>
      </aside>
      <section>
        {error && <p className="error">{error}</p>}
        <p className="count-line">
          {loading ? 'Се вчитува…' : `${products.length} производи`}
          {params.get('q') && ` за „${params.get('q')}“`}
        </p>
        <div className="product-grid">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} promotion={promotion} />
          ))}
        </div>
        {!loading && !error && products.length === 0 && <p>Нема производи за овие филтри.</p>}
      </section>
    </div>
  );
}
