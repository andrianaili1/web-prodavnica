import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { formatDate, forumCategories } from '../format';
import { useAuth } from '../state';

const emptyTopic = { title: '', body: '', category: 'general' };

export default function Forum() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [topics, setTopics] = useState(null);
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyTopic);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/forum').then((data) => setTopics(data.topics)).catch((err) => setError(err.message));
  }, []);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await api('/api/forum', { method: 'POST', body: form });
      navigate(`/forum/${data.topic.id}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const search = query.trim().toLowerCase();
  const visible = (topics || []).filter((topic) => (
    (!category || topic.category === category)
    && (!search || `${topic.title} ${topic.body}`.toLowerCase().includes(search))
  ));

  return (
    <section className="forum-page">
      <div className="forum-head">
        <div>
          <h1>Форум</h1>
          <p className="lede">Место каде што купувачите разменуваат искуства, прашања и совети на различни теми.</p>
        </div>
        {user ? (
          <button type="button" className="button" onClick={() => { setOpen(!open); setError(''); }}>
            {open ? 'Затвори' : 'Нова тема'}
          </button>
        ) : (
          <Link className="button" to="/najava" state={{ from: '/forum' }}>Најави се за нова тема</Link>
        )}
      </div>

      {error && <p className="error">{error}</p>}

      {user && open && (
        <form className="stack-form forum-form" onSubmit={submit}>
          <label>
            Категорија
            <select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
              {Object.entries(forumCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            Наслов
            <input value={form.title} maxLength="120" onChange={(event) => setForm({ ...form, title: event.target.value })} required />
          </label>
          <label>
            Текст
            <textarea rows="4" maxLength="3000" value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} required />
          </label>
          <button className="button" type="submit" disabled={busy}>{busy ? 'Се објавува…' : 'Објави'}</button>
        </form>
      )}

      <div className="forum-tools">
        <div className="forum-chips">
          <button type="button" className={!category ? 'on' : ''} onClick={() => setCategory('')}>Сите</button>
          {Object.entries(forumCategories).map(([value, label]) => (
            <button key={value} type="button" className={category === value ? 'on' : ''} onClick={() => setCategory(value)}>{label}</button>
          ))}
        </div>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Пребарај теми" aria-label="Пребарај теми" />
      </div>

      {!topics && !error && <p className="hint">Се вчитуваат темите…</p>}
      {topics && visible.length === 0 && <p className="hint">Нема теми за овој избор.</p>}
      <ul className="forum-list">
        {visible.map((topic) => (
          <li key={topic.id}>
            <Link to={`/forum/${topic.id}`}>
              <div>
                <span className="forum-tag">{forumCategories[topic.category] || forumCategories.general}</span>
                <h3>{topic.title}</h3>
                <p className="forum-excerpt">{topic.body}</p>
                <small>{topic.author} · последна активност {formatDate(topic.last_activity)}</small>
              </div>
              <span className="forum-count"><b>{topic.replies}</b>{topic.replies === 1 ? 'одговор' : 'одговори'}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
