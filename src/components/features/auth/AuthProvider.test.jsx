import { useContext } from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AuthProvider } from './AuthProvider';
import { AuthContext } from './AuthContext';

import { signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';

vi.mock('firebase/auth', () => ({
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(),
}));

vi.mock('../../../services/firebase', () => ({
  auth: { name: 'auth' },
  googleProvider: { name: 'provider' },
}));

vi.mock('../../../services/api', () => ({
  validateInvestor: vi.fn(() => Promise.resolve({ valid: true })),
  loginWithEmailPassword: vi.fn(),
  loginWithGoogleIdToken: vi.fn(),
  logoutSession: vi.fn(() => Promise.resolve()),
}));

import { validateInvestor, loginWithGoogleIdToken, logoutSession } from '../../../services/api';
import { storeSessionToken, notifySessionExpired } from '../../../services/sessionToken';

const ContextConsumer = () => {
  const { user, loading, loginWithGoogle, loginWithEmail, logout, validationError, authNotice } =
    useContext(AuthContext);
  return (
    <div>
      <div>{loading ? 'loading' : 'ready'}</div>
      <div>{user?.email ?? 'no-user'}</div>
      {validationError && <div data-testid="validation-error">{validationError}</div>}
      {authNotice && <div data-testid="auth-notice">{authNotice}</div>}
      <button onClick={loginWithGoogle}>loginGoogle</button>
      <button onClick={() => loginWithEmail('a@b.com', 'pass123')}>loginEmail</button>
      <button onClick={logout}>logout</button>
    </div>
  );
};

describe('AuthProvider', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    globalThis.localStorage?.clear();
    validateInvestor.mockResolvedValue({ valid: true });
    onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb(null);
      return () => {};
    });
  });

  it('sets user from onAuthStateChanged and stops loading', async () => {
    onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb({ email: 'test@example.com' });
      return () => {};
    });

    render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>,
    );

    expect(await screen.findByText('ready')).toBeInTheDocument();
    expect(screen.getByText('test@example.com')).toBeInTheDocument();
  });

  it('loginWithGoogle calls signInWithPopup and validates investor', async () => {
    onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb(null);
      return () => {};
    });
    signInWithPopup.mockResolvedValueOnce({ user: { email: 'a@b.com' } });

    render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByText('loginGoogle'));

    await waitFor(() => {
      expect(signInWithPopup).toHaveBeenCalledTimes(1);
    });
    expect(validateInvestor).toHaveBeenCalledWith('a@b.com');
  });

  it('loginWithEmail stores session and sets user on success', async () => {
    const { loginWithEmailPassword } = await import('../../../services/api');
    loginWithEmailPassword.mockResolvedValueOnce({
      data: { email: 'a@b.com', name: 'Test User' },
      error: null,
    });
    onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb(null);
      return () => {};
    });

    render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByText('loginEmail'));

    await waitFor(() => {
      expect(screen.getByText('a@b.com')).toBeInTheDocument();
    });
    expect(loginWithEmailPassword).toHaveBeenCalledWith('a@b.com', 'pass123');
  });

  it('loginWithEmail sets validationError on API error', async () => {
    const { loginWithEmailPassword } = await import('../../../services/api');
    loginWithEmailPassword.mockResolvedValueOnce({
      data: null,
      error: 'Credenciales inválidas',
    });
    onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb(null);
      return () => {};
    });

    render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByText('loginEmail'));

    await waitFor(() => {
      expect(screen.getByTestId('validation-error')).toHaveTextContent('Credenciales inválidas');
    });
  });

  it('logout calls signOut', async () => {
    onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb({ email: 'test@example.com' });
      return () => {};
    });
    signOut.mockResolvedValueOnce();

    render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByText('logout'));
    await waitFor(() => {
      expect(signOut).toHaveBeenCalledTimes(1);
    });
  });

  it('restores user from stored session on mount after validation', async () => {
    const session = { email: 'stored@example.com', name: 'Stored', authMethod: 'email', v: 2 };
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(JSON.stringify(session));
    onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb(null);
      return () => {};
    });

    render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('stored@example.com')).toBeInTheDocument();
    });
    expect(validateInvestor).toHaveBeenCalledWith('stored@example.com');
    expect(screen.getByText('ready')).toBeInTheDocument();
  });

  it('clears stored session when investor is inactive on refresh', async () => {
    validateInvestor.mockResolvedValueOnce({
      valid: false,
      error: 'Investor account is not active',
    });
    const session = { email: 'inactive@example.com', name: 'Inactive', authMethod: 'email', v: 2 };
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(JSON.stringify(session));
    onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb(null);
      return () => {};
    });

    render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('validation-error')).toHaveTextContent(
        /Tu cuenta de inversor no está activa/,
      );
    });
    expect(screen.getByText('no-user')).toBeInTheDocument();
  });

  it('loginWithGoogle sets validationError when investor not found', async () => {
    validateInvestor.mockResolvedValueOnce({
      valid: false,
      error: 'Investor not found in database',
    });
    signInWithPopup.mockResolvedValueOnce({ user: { email: 'new@example.com' } });
    onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb(null);
      return () => {};
    });

    render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByText('loginGoogle'));

    await waitFor(() => {
      expect(screen.getByTestId('validation-error')).toHaveTextContent(
        /No estás registrado como inversor/,
      );
    });
    expect(signOut).toHaveBeenCalled();
  });

  it('loginWithGoogle sets validationError when account inactive', async () => {
    validateInvestor.mockResolvedValueOnce({
      valid: false,
      error: 'Investor account is not active',
    });
    signInWithPopup.mockResolvedValueOnce({ user: { email: 'inactive@example.com' } });
    onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb(null);
      return () => {};
    });

    render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByText('loginGoogle'));

    await waitFor(() => {
      expect(screen.getByTestId('validation-error')).toHaveTextContent(
        /Tu cuenta de inversor no está activa/,
      );
    });
  });

  it('logout returns error when signOut throws', async () => {
    onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb({ email: 'test@example.com' });
      return () => {};
    });
    signOut.mockRejectedValueOnce(new Error('Sign out failed'));

    render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByText('logout'));
    await waitFor(() => {
      expect(signOut).toHaveBeenCalledTimes(1);
    });
  });

  it('loginWithGoogle sets validationError for generic validation error', async () => {
    validateInvestor.mockResolvedValueOnce({
      valid: false,
      error: 'Custom validation error',
    });
    signInWithPopup.mockResolvedValueOnce({ user: { email: 'custom@example.com' } });
    onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb(null);
      return () => {};
    });

    render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByText('loginGoogle'));

    await waitFor(() => {
      expect(screen.getByTestId('validation-error')).toHaveTextContent(
        /Error de validación: Custom validation error/,
      );
    });
  });

  it('loginWithGoogle returns error when popup throws', async () => {
    signInWithPopup.mockRejectedValueOnce(new Error('Network error'));
    onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb(null);
      return () => {};
    });

    render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByText('loginGoogle'));

    await waitFor(() => {
      expect(signInWithPopup).toHaveBeenCalledTimes(1);
    });
  });

  describe('session token (llave del servidor)', () => {
    const googleUser = (email = 'g@gmail.com') => ({
      email,
      getIdToken: vi.fn(() => Promise.resolve('firebase-id-token')),
    });

    const renderProvider = () =>
      render(
        <AuthProvider>
          <ContextConsumer />
        </AuthProvider>,
      );

    it('asks once for the password again when the stored session is from the previous app', async () => {
      globalThis.localStorage.setItem(
        'winbit_session',
        JSON.stringify({ email: 'old@example.com', name: 'Old', authMethod: 'email' }),
      );

      renderProvider();

      expect(await screen.findByTestId('auth-notice')).toHaveTextContent(
        'Por seguridad, ingresá de nuevo tu contraseña.',
      );
      expect(screen.getByText('no-user')).toBeInTheDocument();
      expect(validateInvestor).not.toHaveBeenCalled();
      expect(globalThis.localStorage.getItem('winbit_session')).toBeNull();
    });

    it('restores a password session that already has its token', async () => {
      globalThis.localStorage.setItem(
        'winbit_session',
        JSON.stringify({ email: 'ana@example.com', name: 'Ana', authMethod: 'email' }),
      );
      storeSessionToken({ token: 'tok', email: 'ana@example.com' });

      renderProvider();

      expect(await screen.findByText('ana@example.com')).toBeInTheDocument();
      expect(screen.queryByTestId('auth-notice')).not.toBeInTheDocument();
    });

    it('gets the token silently for a Google user', async () => {
      const user = googleUser();
      loginWithGoogleIdToken.mockResolvedValueOnce({ data: { email: 'g@gmail.com' }, error: null });
      onAuthStateChanged.mockImplementation((_auth, cb) => {
        cb(user);
        return () => {};
      });

      renderProvider();

      expect(await screen.findByText('g@gmail.com')).toBeInTheDocument();
      expect(loginWithGoogleIdToken).toHaveBeenCalledWith('firebase-id-token');
      expect(screen.queryByTestId('auth-notice')).not.toBeInTheDocument();
    });

    it('does not ask for a new token when the Google user already has one', async () => {
      storeSessionToken({ token: 'tok', email: 'g@gmail.com' });
      onAuthStateChanged.mockImplementation((_auth, cb) => {
        cb(googleUser());
        return () => {};
      });

      renderProvider();

      expect(await screen.findByText('g@gmail.com')).toBeInTheDocument();
      expect(loginWithGoogleIdToken).not.toHaveBeenCalled();
    });

    it('keeps the Google user in when the server cannot give a token yet', async () => {
      loginWithGoogleIdToken.mockResolvedValueOnce({
        data: null,
        error: 'no disponible',
        code: 'google_unavailable',
      });
      onAuthStateChanged.mockImplementation((_auth, cb) => {
        cb(googleUser());
        return () => {};
      });

      renderProvider();

      expect(await screen.findByText('g@gmail.com')).toBeInTheDocument();
    });

    it('signs out a Google user that is not an investor', async () => {
      loginWithGoogleIdToken.mockResolvedValueOnce({
        data: null,
        error: 'Investor not found in database',
        code: 'not_registered',
      });
      onAuthStateChanged.mockImplementation((_auth, cb) => {
        cb(googleUser('stranger@gmail.com'));
        return () => {};
      });

      renderProvider();

      expect(await screen.findByTestId('validation-error')).toHaveTextContent(
        /No estás registrado como inversor/,
      );
      expect(screen.getByText('no-user')).toBeInTheDocument();
      expect(signOut).toHaveBeenCalled();
    });

    it('sends the user to sign in again when the server says the session expired', async () => {
      globalThis.localStorage.setItem(
        'winbit_session',
        JSON.stringify({ email: 'ana@example.com', name: 'Ana', authMethod: 'email', v: 2 }),
      );
      storeSessionToken({ token: 'tok', email: 'ana@example.com' });
      signOut.mockResolvedValue();

      renderProvider();
      expect(await screen.findByText('ana@example.com')).toBeInTheDocument();

      act(() => notifySessionExpired());

      expect(await screen.findByTestId('auth-notice')).toHaveTextContent(
        'Tu sesión venció. Ingresá de nuevo.',
      );
      expect(screen.getByText('no-user')).toBeInTheDocument();
      expect(globalThis.localStorage.getItem('winbit_session')).toBeNull();
    });

    it('logout closes the session on the server', async () => {
      onAuthStateChanged.mockImplementation((_auth, cb) => {
        cb({ email: 'test@example.com' });
        return () => {};
      });
      signOut.mockResolvedValueOnce();

      renderProvider();
      fireEvent.click(screen.getByText('logout'));

      await waitFor(() => expect(logoutSession).toHaveBeenCalledTimes(1));
    });
  });
});
