import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import Layout from './components/Layout';
import Home from './pages/Home';
import Catalog from './pages/Catalog';
import Product from './pages/Product';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import Login from './pages/Login';
import Register from './pages/Register';
import Account from './pages/Account';
import Order from './pages/Order';
import Forum from './pages/Forum';
import Topic from './pages/Topic';
import Admin from './pages/Admin';
import About from './pages/About';
import { useAuth } from './state';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function Private({ children, admin = false }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <p className="page-note">Се вчитува профилот…</p>;
  if (!user) return <Navigate to="/najava" replace state={{ from: location.pathname }} />;
  if (admin && user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="katalog" element={<Catalog />} />
          <Route path="za-nas" element={<About />} />
          <Route path="proizvod/:id" element={<Product />} />
          <Route path="kosnicka" element={<Cart />} />
          <Route path="plakanje" element={<Private><Checkout /></Private>} />
          <Route path="najava" element={<Login />} />
          <Route path="registracija" element={<Register />} />
          <Route path="profil" element={<Private><Account /></Private>} />
          <Route path="naracka/:id" element={<Private><Order /></Private>} />
          <Route path="forum" element={<Forum />} />
          <Route path="forum/:id" element={<Topic />} />
          <Route path="admin" element={<Private admin><Admin /></Private>} />
          <Route path="*" element={<p className="page-note">Страницата не постои.</p>} />
        </Route>
      </Routes>
    </>
  );
}
