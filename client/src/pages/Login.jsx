import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../state';

export default function Login() {
  const { login, user } = useAuth();
  const location = useLocation();
  const [loginName, setLoginName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) {
    const target = location.state?.from || (user.role === 'admin' ? '/admin' : '/profil');
    return <Navigate to={target} replace />;
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(loginName, password);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <section className="narrow">
      <h1>Најава</h1>
      <form className="stack-form" onSubmit={submit}>
        <label>
          Корисничко име или е-пошта
          <input value={loginName} onChange={(event) => setLoginName(event.target.value)} autoComplete="username" required />
        </label>
        <label>
          Лозинка
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="button" type="submit" disabled={busy}>{busy ? 'Се најавува…' : 'Најави се'}</button>
      </form>
      <p className="hint">Немаш профил? <Link to="/registracija" state={location.state}>Регистрирај се</Link></p>
    </section>
  );
}
