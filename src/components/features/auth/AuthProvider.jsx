import { useState, useEffect, useCallback, useRef } from 'react';
import { signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { auth, googleProvider } from '../../../services/firebase';
import {
  validateInvestor,
  loginWithEmailPassword as apiLoginEmail,
  loginWithGoogleIdToken,
  logoutSession,
} from '../../../services/api';
import { clearSessionToken, getTokenFor, onSessionExpired } from '../../../services/sessionToken';
import { getDevBypassUser, isDevBypassEnabled } from '../../../config/devAuth';
import { i18n } from '../../../i18n';

import { AuthContext } from './AuthContext';

const SESSION_KEY = 'winbit_session';
// 2 = sesión por clave creada por la versión de la app que pide llave al servidor.
// Una sesión sin versión es de la app anterior: se pide la clave una vez más.
const SESSION_VERSION = 2;

const getStoredSession = () => {
  try {
    const raw = globalThis?.localStorage?.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.email && parsed?.authMethod === 'email') return parsed;
    return null;
  } catch {
    return null;
  }
};

const storeSession = (data) => {
  try {
    globalThis?.localStorage?.setItem(SESSION_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
};

const clearStoredSession = () => {
  try {
    globalThis?.localStorage?.removeItem(SESSION_KEY);
  } catch {
    // ignore storage errors
  }
};

const validationMessage = (error) => {
  if (error === 'Investor not found in database') {
    return i18n.t('auth.validation.notRegistered');
  }
  if (error === 'Investor account is not active') {
    return i18n.t('auth.validation.inactive');
  }
  if (error) {
    return i18n.t('auth.validation.generic', { error });
  }
  return i18n.t('auth.validation.unauthorized');
};

// null si el inversor puede seguir; si no, { notice } (hay que volver a
// ingresar) o { error } (no es inversor o está inactivo).
const validateAndReject = async (email) => {
  const validation = await validateInvestor(email);
  if (validation.valid) return null;
  if (validation.error === 'SESSION_REQUIRED') {
    return { notice: i18n.t('auth.notice.sessionExpired') };
  }
  return { error: validationMessage(validation.error) };
};

const firebaseEmail = (firebaseUser) =>
  firebaseUser?.email ?? firebaseUser?.providerData?.[0]?.email ?? null;

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [validationError, setValidationError] = useState(null);
  const [isValidated, setIsValidated] = useState(false);
  // Aviso (no error) para la pantalla de ingreso: "ingresá de nuevo tu contraseña", "tu sesión venció".
  const [authNotice, setAuthNotice] = useState(null);
  const [reloginEmail, setReloginEmail] = useState(null);
  const googleExchangeRef = useRef(null);

  // Ingreso con Google: cambia la constancia de Firebase por la llave de Winbit,
  // en silencio. Si el servidor no la entrega (todavía no configurado, sin
  // conexión), la app sigue como antes. Solo corta si el mail no es de un
  // inversor activo.
  const ensureGoogleSession = useCallback(async (firebaseUser) => {
    if (getTokenFor(firebaseEmail(firebaseUser))) return { rejected: false, hasToken: true };

    if (!googleExchangeRef.current) {
      googleExchangeRef.current = (async () => {
        try {
          const idToken = await firebaseUser.getIdToken();
          const result = await loginWithGoogleIdToken(idToken);
          if (result?.code === 'not_registered') {
            return { rejected: true, message: validationMessage('Investor not found in database') };
          }
          if (result?.code === 'inactive') {
            return { rejected: true, message: validationMessage('Investor account is not active') };
          }
          return { rejected: false, hasToken: Boolean(result) && !result.error };
        } catch {
          return { rejected: false, hasToken: false };
        } finally {
          googleExchangeRef.current = null;
        }
      })();
    }
    return googleExchangeRef.current;
  }, []);

  // La llave venció o la cerraron (desde el admin o al cambiar la clave en otro
  // dispositivo): se cierra todo y se pide ingresar de nuevo.
  useEffect(
    () =>
      onSessionExpired(() => {
        clearStoredSession();
        setUser(null);
        setAuthNotice(i18n.t('auth.notice.sessionExpired'));
        Promise.resolve()
          .then(() => signOut(auth))
          .catch(() => {});
      }),
    [],
  );

  useEffect(() => {
    if (isDevBypassEnabled()) {
      setUser(getDevBypassUser());
      setIsValidated(true);
      setLoading(false);
      return undefined;
    }

    let cancelled = false;

    const bootstrapStoredSession = async () => {
      const storedSession = getStoredSession();
      if (!storedSession) return;

      const hasToken = Boolean(getTokenFor(storedSession.email));
      if (!hasToken && storedSession.v !== SESSION_VERSION) {
        clearStoredSession();
        setUser(null);
        setReloginEmail(storedSession.email);
        setAuthNotice(i18n.t('auth.notice.reenterPassword'));
        setIsValidated(true);
        setLoading(false);
        return;
      }

      const rejection = await validateAndReject(storedSession.email);
      if (cancelled) return;

      if (rejection) {
        clearStoredSession();
        clearSessionToken();
        setUser(null);
        if (rejection.notice) {
          setReloginEmail(storedSession.email);
          setAuthNotice(rejection.notice);
        } else {
          setValidationError(rejection.error);
        }
        setIsValidated(true);
        setLoading(false);
        return;
      }

      setUser({
        email: storedSession.email,
        displayName: storedSession.name,
        authMethod: 'email',
      });
      setIsValidated(true);
      setLoading(false);
    };

    bootstrapStoredSession();

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (cancelled) return;

      if (currentUser) {
        const session = getStoredSession();
        if (!session || session.authMethod !== 'email') {
          clearStoredSession();
          const outcome = await ensureGoogleSession(currentUser);
          if (cancelled) return;
          if (outcome.rejected) {
            setUser(null);
            setValidationError(outcome.message);
            await signOut(auth);
          } else {
            setUser(currentUser);
          }
        }
      } else if (!getStoredSession()) {
        setUser((prev) => {
          if (prev?.authMethod === 'email') return prev;
          return null;
        });
      }

      if (!cancelled) {
        setLoading(false);
        setIsValidated(true);
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [ensureGoogleSession]);

  const loginWithGoogle = async () => {
    setValidationError(null);
    setAuthNotice(null);
    setIsValidated(false);

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const outcome = await ensureGoogleSession(result.user);
      let errorMessage = outcome.rejected ? outcome.message : null;
      // Sin llave (servidor viejo o sin configurar): se valida como antes.
      if (!errorMessage && !outcome.hasToken) {
        const rejection = await validateAndReject(firebaseEmail(result.user));
        errorMessage = rejection?.error ?? rejection?.notice ?? null;
      }
      if (errorMessage) {
        setValidationError(errorMessage);
        setIsValidated(true);
        clearSessionToken();
        await signOut(auth);
        return { user: null, error: { code: 'auth/unauthorized', message: errorMessage } };
      }
      setUser(result.user);
      setIsValidated(true);
      return { user: result.user, error: null };
    } catch (error) {
      return {
        user: null,
        error: {
          code: error?.code ?? 'auth/unknown',
          message: error?.message ?? 'Unknown authentication error',
        },
      };
    }
  };

  const loginWithEmail = async (email, password) => {
    setValidationError(null);
    setIsValidated(false);

    const result = await apiLoginEmail(email, password);

    if (result.error) {
      setValidationError(result.error);
      setIsValidated(true);
      return {
        user: null,
        error: { code: 'auth/invalid-credentials', message: result.error },
      };
    }

    const investorUser = {
      email: result.data.email,
      displayName: result.data.name,
      authMethod: 'email',
    };

    storeSession({
      email: result.data.email,
      name: result.data.name,
      authMethod: 'email',
      v: SESSION_VERSION,
    });
    setUser(investorUser);
    setValidationError(null);
    setAuthNotice(null);
    setReloginEmail(null);
    setIsValidated(true);

    return { user: investorUser, error: null };
  };

  const loginWithDevBypass = useCallback(() => {
    if (!isDevBypassEnabled()) {
      return { user: null, error: { message: 'Dev bypass not available' } };
    }
    const devUser = getDevBypassUser();
    setUser(devUser);
    setValidationError(null);
    setIsValidated(true);
    return { user: devUser, error: null };
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutSession();
      clearStoredSession();
      setUser(null);
      await signOut(auth);
      return { error: null };
    } catch (error) {
      return { error: error.message };
    }
  }, []);

  // Para email/password: user tiene { email, displayName, authMethod }
  // Para Google: user es Firebase User con .email o .providerData[0].email
  const userEmail =
    user?.email ?? user?.providerData?.[0]?.email ?? getStoredSession()?.email ?? null;

  const value = {
    user,
    userEmail,
    loading,
    loginWithGoogle,
    loginWithEmail,
    loginWithDevBypass,
    logout,
    validationError,
    clearValidationError: () => setValidationError(null),
    authNotice,
    reloginEmail,
    clearAuthNotice: () => setAuthNotice(null),
    isValidated,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
