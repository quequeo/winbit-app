/**
 * Llave de sesión del servidor (token). La entrega winbit-rails al iniciar
 * sesión (con clave o con Google) y la app la manda en cada pedido
 * (Authorization: Bearer). Se guarda junto con el email de su dueño para no
 * usar nunca la llave de otra cuenta.
 */

const TOKEN_KEY = 'winbit_api_token';

const storage = () => globalThis?.localStorage;

export const getStoredToken = () => {
  try {
    const raw = storage()?.getItem(TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.token || !parsed?.email) return null;
    if (parsed.expiresAt && Date.parse(parsed.expiresAt) <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
};

/** La llave guardada, solo si es de ese email. */
export const getTokenFor = (email) => {
  const stored = getStoredToken();
  if (!stored || !email) return null;
  return stored.email.toLowerCase() === String(email).toLowerCase() ? stored.token : null;
};

export const getSessionToken = () => getStoredToken()?.token ?? null;

export const storeSessionToken = ({ token, expiresAt, email }) => {
  if (!token || !email) return;
  try {
    storage()?.setItem(
      TOKEN_KEY,
      JSON.stringify({ token, expiresAt: expiresAt ?? null, email: String(email).toLowerCase() }),
    );
  } catch {
    // ignore storage errors
  }
};

export const clearSessionToken = () => {
  try {
    storage()?.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
};

// Avisos de "la sesión venció o la cerraron" (401 session_required): el
// AuthProvider se suscribe y manda al inversor a iniciar sesión de nuevo.
const expiredListeners = new Set();

export const onSessionExpired = (listener) => {
  expiredListeners.add(listener);
  return () => expiredListeners.delete(listener);
};

export const notifySessionExpired = () => {
  expiredListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // un listener roto no frena a los demás
    }
  });
};
