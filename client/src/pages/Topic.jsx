import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { formatDate, forumCategories } from '../format';
import { useAuth } from '../state';

function Post({ post, own }) {
  return (
    <li className={own ? 'forum-post own' : 'forum-post'}>
      <span className="forum-avatar" aria-hidden="true">{post.author.charAt(0)}</span>
      <div>
        <p className="forum-meta"><strong>{post.author}</strong> · {formatDate(post.created_at)}</p>
        <p className="forum-body">{post.body}</p>
      </div>
    </li>
  );
}

export default function Topic() {
  const { id } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function load() {
    return api(`/api/forum/${id}`).then(setData);
  }

  useEffect(() => {
    setData(null);
    setError('');
    load().catch((err) => setError(err.message));
  }, [id]);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api(`/api/forum/${id}/replies`, { method: 'POST', body: { body } });
      setBody('');
      await load();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  if (error && !data) return <p className="page-note error">{error}</p>;
  if (!data) return <p className="page-note">Се вчитува темата…</p>;

  return (
    <section className="forum-page">
      <p><Link to="/forum">← Назад кон форумот</Link></p>
      <span className="forum-tag">{forumCategories[data.topic.category] || forumCategories.general}</span>
      <h1>{data.topic.title}</h1>
      <ul className="forum-thread">
        <Post post={data.topic} own={data.topic.user_id === user?.id} />
        {data.replies.map((reply) => <Post key={reply.id} post={reply} own={reply.user_id === user?.id} />)}
      </ul>
      {data.replies.length === 0 && <p className="hint">Сè уште нема одговори.</p>}
      {user ? (
        <form className="stack-form forum-form" onSubmit={submit}>
          <label>
            Вашиот одговор
            <textarea rows="3" maxLength="2000" value={body} onChange={(event) => setBody(event.target.value)} required />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="button" type="submit" disabled={busy}>{busy ? 'Се испраќа…' : 'Одговори'}</button>
        </form>
      ) : (
        <p className="hint"><Link to="/najava" state={{ from: `/forum/${id}` }}>Најави се</Link> за да одговориш.</p>
      )}
    </section>
  );
}
