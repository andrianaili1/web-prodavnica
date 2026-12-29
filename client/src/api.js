let refreshing = null;

function refreshSession() {
  if (!refreshing) {
    refreshing = fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

export async function api(path, options = {}, retry = true) {
  const { body, headers, ...rest } = options;
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  let response;
  try {
    response = await fetch(path, {
      credentials: 'include',
      headers: {
        ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      ...rest,
      body: body && !isForm && typeof body !== 'string' ? JSON.stringify(body) : body,
    });
  } catch {
    throw new Error('Серверот не е достапен. Проверете дали е стартуван.');
  }

  const canRefresh = !path.startsWith('/api/auth/') || path === '/api/auth/me';
  if (response.status === 401 && retry && canRefresh && await refreshSession()) {
    return api(path, options, false);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const fallback = response.status >= 500 ? 'Серверот сè уште се стартува. Обидете се повторно.' : 'Грешка во барањето.';
    const error = new Error(data.error || fallback);
    error.status = response.status;
    throw error;
  }
  return data;
}
