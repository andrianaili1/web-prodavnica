import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api';

const AuthContext = createContext(null);
const CartContext = createContext(null);
const GUEST_KEY = 'vela-guest-cart';

function readGuest() {
  try {
    const parsed = JSON.parse(localStorage.getItem(GUEST_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeGuest(items) {
  localStorage.setItem(GUEST_KEY, JSON.stringify(items));
}

export function AppState({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [items, setItems] = useState([]);

  async function syncGuestIntoAccount() {
    const guest = readGuest();
    localStorage.removeItem(GUEST_KEY);
    const merged = await api('/api/cart/merge', {
      method: 'POST',
      body: {
        items: guest.map((item) => ({ variantId: item.variant_id, quantity: item.quantity })),
      },
    });
    setItems(merged.items);
  }

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const data = await api('/api/auth/me');
        if (ignore) return;
        setUser(data.user);
        if (readGuest().length) await syncGuestIntoAccount();
        else {
          const cart = await api('/api/cart');
          if (!ignore) setItems(cart.items);
        }
      } catch {
        if (!ignore) setItems(readGuest());
      } finally {
        if (!ignore) setReady(true);
      }
    })();
    return () => {
      ignore = true;
    };
  }, []);

  async function login(loginName, password) {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: { login: loginName, password },
    });
    await syncGuestIntoAccount();
    setUser(data.user);
    return data.user;
  }

  async function register(payload) {
    const data = await api('/api/auth/register', { method: 'POST', body: payload });
    await syncGuestIntoAccount();
    setUser(data.user);
    return data.user;
  }

  async function logout() {
    await api('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setItems([]);
    localStorage.removeItem(GUEST_KEY);
  }

  async function addItem(entry, quantity = 1) {
    if (user) {
      const data = await api('/api/cart/items', {
        method: 'POST',
        body: { variantId: entry.variant_id, quantity },
      });
      setItems(data.items);
      return;
    }
    const next = readGuest();
    const found = next.find((item) => item.variant_id === entry.variant_id);
    if ((found?.quantity || 0) + quantity > entry.available) {
      throw new Error(`Нема доволно залиха за ${entry.name}.`);
    }
    if (found) found.quantity += quantity;
    else next.push({ ...entry, id: `g-${entry.variant_id}`, quantity });
    writeGuest(next);
    setItems(next);
  }

  async function updateItem(id, quantity) {
    if (user) {
      const data = await api(`/api/cart/items/${id}`, { method: 'PATCH', body: { quantity } });
      setItems(data.items);
      return;
    }
    const next = readGuest().map((item) => (item.id === id ? { ...item, quantity: Math.min(quantity, item.available || quantity) } : item));
    writeGuest(next);
    setItems(next);
  }

  async function changeVariant(item, variant) {
    if (variant.id === item.variant_id) return;
    if (user) {
      const data = await api(`/api/cart/items/${item.id}`, {
        method: 'PATCH',
        body: { quantity: item.quantity, variantId: variant.id },
      });
      setItems(data.items);
      return;
    }
    const guest = readGuest();
    const existing = guest.find((entry) => entry.variant_id === variant.id);
    const quantity = item.quantity + (existing?.quantity || 0);
    if (quantity > variant.available) throw new Error('Нема доволно залиха за бараната количина.');
    const next = guest
      .filter((entry) => entry !== existing)
      .map((entry) => (entry.id === item.id ? {
        ...entry,
        id: `g-${variant.id}`,
        variant_id: variant.id,
        size: variant.size,
        color: variant.color,
        sku: variant.sku,
        available: variant.available,
        quantity,
      } : entry));
    writeGuest(next);
    setItems(next);
  }

  async function removeItem(id) {
    if (user) {
      const data = await api(`/api/cart/items/${id}`, { method: 'DELETE' });
      setItems(data.items);
      return;
    }
    const next = readGuest().filter((item) => item.id !== id);
    writeGuest(next);
    setItems(next);
  }

  function clearLocal() {
    setItems([]);
  }

  const count = items.reduce((sum, item) => sum + Number(item.quantity), 0);
  const subtotal = items.reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0);

  const authValue = useMemo(() => ({ user, ready, login, register, logout }), [user, ready]);
  const cartValue = useMemo(
    () => ({ items, count, subtotal, addItem, updateItem, changeVariant, removeItem, clearLocal }),
    [items, count, subtotal, user],
  );

  return (
    <AuthContext.Provider value={authValue}>
      <CartContext.Provider value={cartValue}>{children}</CartContext.Provider>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

export function useCart() {
  return useContext(CartContext);
}
