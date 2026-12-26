import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { LoginPage } from './LoginPage';
import { useAuth } from '../hooks/useAuth';
import { requestPasswordReset } from '../services/api';

vi.mock('../hooks/useAuth');
vi.mock('../services/api', () => ({
  requestPasswordReset: vi.fn(),
}));

const defaultMock = {
  user: null,
  loading: false,
  loginWithGoogle: vi.fn().mockResolvedValue({ user: {}, error: null }),
  loginWithEmail: vi.fn().mockResolvedValue({ user: {}, error: null }),
  clearValidationError: vi.fn(),
  validationError: null,
};

const renderAt = (path) => {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<div>Dashboard</div>} />
      </Routes>
    </MemoryRouter>,
  );
};

const switchToEmailMode = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar con email y contraseña' }));
};

const clickGoogleLoginButton = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Acceder con Google' }));
};

describe('LoginPage', () => {
  it('shows spinner while auth is loading', () => {
    useAuth.mockReturnValue({ ...defaultMock, loading: true });

    renderAt('/login');
    expect(screen.queryByRole('button', { name: 'Acceder con Google' })).not.toBeInTheDocument();
  });

  it('redirects to dashboard when already logged in', () => {
    useAuth.mockReturnValue({ ...defaultMock, user: { email: 'test@example.com' } });

    renderAt('/login');
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
  });

  it('shows Google sign-in by default without email fields', () => {
    useAuth.mockReturnValue(defaultMock);

    renderAt('/login');
    expect(screen.getByRole('button', { name: 'Acceder con Google' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Ingresar con email y contraseña' }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Correo electrónico')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(screen.getByText(/Acceso exclusivo para inversores registrados/)).toBeInTheDocument();
    expect(
      screen.getByText(/Tu información está protegida con protocolos de seguridad avanzados/),
    ).toBeInTheDocument();
    expect(screen.getByText(/© 2026 Winbit/)).toBeInTheDocument();
  });

  it('shows email/password form when choosing email access', () => {
    useAuth.mockReturnValue(defaultMock);

    renderAt('/login');
    switchToEmailMode();
    expect(screen.getByLabelText('Correo electrónico')).toBeInTheDocument();
    expect(screen.getByLabelText(/Contraseña/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ingresar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Acceder con Google' })).not.toBeInTheDocument();
  });

  it('calls loginWithEmail on email form submit', async () => {
    const loginWithEmail = vi.fn().mockResolvedValue({ user: {}, error: null });
    useAuth.mockReturnValue({ ...defaultMock, loginWithEmail });

    renderAt('/login');
    switchToEmailMode();
    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'test@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Contraseña/), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

    await waitFor(() => {
      expect(loginWithEmail).toHaveBeenCalledWith('test@example.com', 'secret123');
    });
  });

  it('shows email login error', async () => {
    const loginWithEmail = vi.fn().mockResolvedValue({
      user: null,
      error: { code: 'auth/invalid-credentials', message: 'Credenciales inválidas' },
    });
    useAuth.mockReturnValue({ ...defaultMock, loginWithEmail });

    renderAt('/login');
    switchToEmailMode();
    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'test@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Contraseña/), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(await screen.findByText('Credenciales inválidas')).toBeInTheDocument();
  });

  it('calls loginWithGoogle when clicking Google button', async () => {
    const loginWithGoogle = vi.fn().mockResolvedValue({ user: {}, error: null });
    useAuth.mockReturnValue({ ...defaultMock, loginWithGoogle });

    renderAt('/login');
    clickGoogleLoginButton();

    await waitFor(() => {
      expect(loginWithGoogle).toHaveBeenCalledTimes(1);
    });
  });

  it('shows a friendly error with firebase code', async () => {
    const loginWithGoogle = vi.fn().mockResolvedValue({
      user: null,
      error: { code: 'auth/unauthorized-domain' },
    });
    useAuth.mockReturnValue({ ...defaultMock, loginWithGoogle });

    renderAt('/login');
    clickGoogleLoginButton();

    expect(await screen.findByText(/Este dominio no está autorizado/)).toBeInTheDocument();
    expect(screen.getByText(/\(auth\/unauthorized-domain\)/)).toBeInTheDocument();
  });

  it('shows popup closed error message', async () => {
    const loginWithGoogle = vi.fn().mockResolvedValue({
      user: null,
      error: { code: 'auth/popup-closed-by-user', message: 'Popup closed' },
    });
    useAuth.mockReturnValue({ ...defaultMock, loginWithGoogle });

    renderAt('/login');
    clickGoogleLoginButton();

    expect(
      await screen.findByText(/No se pudo iniciar sesión.*auth\/popup-closed-by-user/),
    ).toBeInTheDocument();
  });

  it('shows cancelled popup error message', async () => {
    const loginWithGoogle = vi.fn().mockResolvedValue({
      user: null,
      error: { code: 'auth/cancelled-popup-request' },
    });
    useAuth.mockReturnValue({ ...defaultMock, loginWithGoogle });

    renderAt('/login');
    clickGoogleLoginButton();

    expect(
      await screen.findByText(/No se pudo iniciar sesión.*auth\/cancelled-popup-request/),
    ).toBeInTheDocument();
  });

  it('shows generic error for unknown errors', async () => {
    const loginWithGoogle = vi.fn().mockResolvedValue({
      user: null,
      error: { code: 'auth/unknown-error', message: 'Something went wrong' },
    });
    useAuth.mockReturnValue({ ...defaultMock, loginWithGoogle });

    renderAt('/login');
    clickGoogleLoginButton();

    expect(
      await screen.findByText(/No se pudo iniciar sesión.*auth\/unknown-error/),
    ).toBeInTheDocument();
  });

  it('shows unauthorized investor message and returns early', async () => {
    const loginWithGoogle = vi.fn().mockResolvedValue({
      user: null,
      error: { code: 'auth/unauthorized', message: 'No estás registrado como inversor' },
    });
    useAuth.mockReturnValue({ ...defaultMock, loginWithGoogle });

    renderAt('/login');
    clickGoogleLoginButton();

    expect(await screen.findByText('No estás registrado como inversor')).toBeInTheDocument();
  });

  it('shows operation not allowed error', async () => {
    const loginWithGoogle = vi.fn().mockResolvedValue({
      user: null,
      error: { code: 'auth/operation-not-allowed' },
    });
    useAuth.mockReturnValue({ ...defaultMock, loginWithGoogle });

    renderAt('/login');
    clickGoogleLoginButton();

    expect(
      await screen.findByText(
        /El inicio de sesión con Google está deshabilitado.*auth\/operation-not-allowed/,
      ),
    ).toBeInTheDocument();
  });

  it('shows unauthorized investor message', async () => {
    useAuth.mockReturnValue({
      ...defaultMock,
      validationError: 'Not an investor',
    });

    renderAt('/login');
    expect(screen.getByText(/Not an investor/)).toBeInTheDocument();
  });
});

describe('LoginPage install hint', () => {
  const ANDROID_UA =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36';
  const originalUA = navigator.userAgent;
  const originalMatchMedia = window.matchMedia;

  const setUserAgent = (ua) =>
    Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });

  beforeEach(() => {
    useAuth.mockReturnValue(defaultMock);
  });

  afterEach(() => {
    setUserAgent(originalUA);
    window.matchMedia = originalMatchMedia;
  });

  it('shows the install link on a phone browser', () => {
    setUserAgent(ANDROID_UA);

    renderAt('/login');
    expect(screen.getByRole('link', { name: 'Ver cómo instalarla' })).toHaveAttribute(
      'href',
      '/instalar',
    );
  });

  it('hides the install link on desktop', () => {
    renderAt('/login');
    expect(screen.queryByRole('link', { name: 'Ver cómo instalarla' })).not.toBeInTheDocument();
  });

  it('hides the install link when the app is already installed', () => {
    setUserAgent(ANDROID_UA);
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === '(display-mode: standalone)',
      media: query,
    }));

    renderAt('/login');
    expect(screen.queryByRole('link', { name: 'Ver cómo instalarla' })).not.toBeInTheDocument();
  });

  describe('session notices and forgot password', () => {
    it('asks for the password again with the email already filled in', () => {
      useAuth.mockReturnValue({
        ...defaultMock,
        authNotice: 'Por seguridad, ingresá de nuevo tu contraseña.',
        reloginEmail: 'ana@example.com',
      });

      renderAt('/login');

      expect(screen.getByRole('status')).toHaveTextContent(
        'Por seguridad, ingresá de nuevo tu contraseña.',
      );
      expect(screen.getByPlaceholderText('tu@email.com')).toHaveValue('ana@example.com');
      expect(screen.getByPlaceholderText('Tu contraseña')).toBeInTheDocument();
    });

    it('sends the reset link from "Olvidaste tu contraseña"', async () => {
      useAuth.mockReturnValue({ ...defaultMock, clearAuthNotice: vi.fn() });
      requestPasswordReset.mockResolvedValueOnce({
        message: 'Si el email corresponde a una cuenta de Winbit, te enviamos un enlace.',
        error: null,
      });

      renderAt('/login');
      switchToEmailMode();
      fireEvent.click(screen.getByRole('button', { name: '¿Olvidaste tu contraseña?' }));
      fireEvent.change(screen.getByPlaceholderText('tu@email.com'), {
        target: { value: ' ana@example.com ' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }));

      expect(await screen.findByRole('status')).toHaveTextContent('te enviamos un enlace');
      expect(requestPasswordReset).toHaveBeenCalledWith('ana@example.com');
      expect(screen.queryByRole('button', { name: 'Enviar enlace' })).not.toBeInTheDocument();
    });

    it('shows the error when the reset link cannot be requested', async () => {
      useAuth.mockReturnValue(defaultMock);
      requestPasswordReset.mockResolvedValueOnce({ message: null, error: 'Demasiados intentos' });

      renderAt('/login');
      switchToEmailMode();
      fireEvent.click(screen.getByRole('button', { name: '¿Olvidaste tu contraseña?' }));
      fireEvent.change(screen.getByPlaceholderText('tu@email.com'), {
        target: { value: 'ana@example.com' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Demasiados intentos');
    });

    it('goes back from the forgot form to the password form', () => {
      useAuth.mockReturnValue(defaultMock);

      renderAt('/login');
      switchToEmailMode();
      fireEvent.click(screen.getByRole('button', { name: '¿Olvidaste tu contraseña?' }));
      fireEvent.click(screen.getByRole('button', { name: 'Volver a ingresar con contraseña' }));

      expect(screen.getByPlaceholderText('Tu contraseña')).toBeInTheDocument();
    });
  });
});
