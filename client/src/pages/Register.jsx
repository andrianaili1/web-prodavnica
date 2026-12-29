import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../state';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ name: '', username: '', email: '', password: '' });
  const [error, setError] = useState('');

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    try {
      await register(form);
      navigate(location.state?.from || '/profil', { replace: true });
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="narrow">
      <h1>Регистрација</h1>
      <form className="stack-form" onSubmit={submit}>
        <label>Име и презиме<input value={form.name} onChange={(event) => setField('name', event.target.value)} required /></label>
        <label>Корисничко име (латиница)<input value={form.username} onChange={(event) => setField('username', event.target.value)} required /></label>
        <label>Е-пошта<input type="email" value={form.email} onChange={(event) => setField('email', event.target.value)} required /></label>
        <label>Лозинка (најмалку 8 знаци)<input type="password" minLength={8} value={form.password} onChange={(event) => setField('password', event.target.value)} required /></label>
        {error && <p className="error">{error}</p>}
        <button className="button" type="submit">Креирај профил</button>
      </form>
      <p className="hint">Веќе имаш профил? <Link to="/najava">Најави се</Link></p>
    </section>
  );
}
