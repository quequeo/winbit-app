import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  apiFetch,
  confirmPasswordReset,
  getInvestorData,
  loginWithEmailPassword,
  loginWithGoogleIdToken,
  logoutSession,
  requestPasswordReset,
  validateInvestor,
} from './api';
import { getSessionToken, onSessionExpired, storeSessionToken } from './sessionToken';

const mockFetch = vi.fn();
global.fetch = mockFetch;

const jsonResponse = (status, body) => {
  const response = {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  };
  response.clone = () => ({ json: () => Promise.resolve(body) });
  return response;
};

describe('api with session token', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    globalThis.localStorage.clear();
  });

  describe('apiFetch', () => {
    it('sends the token as a Bearer header', async () => {
      storeSessionToken({ token: 'tok-1', email: 'a@b.com' });
      mockFetch.mockResolvedValueOnce(jsonResponse(200, {}));

      await apiFetch('/x', { method: 'POST', headers: { 'Content-Type': 'application/json' } });

      expect(mockFetch).toHaveBeenCalledWith('/x', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-1' },
      });
    });

    it('sends no Authorization header without a token', async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(200, {}));

      await apiFetch('/x');

      expect(mockFetch).toHaveBeenCalledWith('/x', {});
    });

    it('clears the token and notifies on 401 session_required', async () => {
      storeSessionToken({ token: 'tok-1', email: 'a@b.com' });
      const listener = vi.fn();
      const unsubscribe = onSessionExpired(listener);
      mockFetch.mockResolvedValueOnce(jsonResponse(401, { code: 'session_required' }));

      const response = await apiFetch('/x');
      unsubscribe();

      expect(response.status).toBe(401);
      expect(getSessionToken()).toBeNull();
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('keeps the session on other 401 errors (wrong current password)', async () => {
      storeSessionToken({ token: 'tok-1', email: 'a@b.com' });
      const listener = vi.fn();
      const unsubscribe = onSessionExpired(listener);
      mockFetch.mockResolvedValueOnce(jsonResponse(401, { error: 'Contraseña actual incorrecta' }));

      await apiFetch('/x');
      unsubscribe();

      expect(getSessionToken()).toBe('tok-1');
      expect(listener).not.toHaveBeenCalled();
    });
  });

  it('getInvestorData carries the token', async () => {
    storeSessionToken({ token: 'tok-1', email: 'a@b.com' });
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, { data: { investor: { email: 'a@b.com' }, portfolio: {} } }),
    );

    await getInvestorData('a@b.com');

    expect(mockFetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok-1');
  });

  it('validateInvestor reports an expired session', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(401, { code: 'session_required' }));

    const result = await validateInvestor('a@b.com');

    expect(result).toEqual({ valid: false, investor: null, error: 'SESSION_REQUIRED' });
  });

  describe('loginWithEmailPassword', () => {
    it('stores the token the server returns', async () => {
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          investor: { email: 'a@b.com', name: 'A' },
          token: 'tok-2',
          expiresAt: '2999-01-01T00:00:00Z',
        }),
      );

      const result = await loginWithEmailPassword('a@b.com', 'secret1');

      expect(result).toEqual({
        data: { email: 'a@b.com', name: 'A' },
        hasToken: true,
        error: null,
      });
      expect(getSessionToken()).toBe('tok-2');
    });

    it('works with a server that does not return a token yet', async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(200, { investor: { email: 'a@b.com' } }));

      const result = await loginWithEmailPassword('a@b.com', 'secret1');

      expect(result.hasToken).toBe(false);
      expect(getSessionToken()).toBeNull();
    });
  });

  describe('loginWithGoogleIdToken', () => {
    it('exchanges the Firebase token for a session token', async () => {
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, { investor: { email: 'g@gmail.com' }, token: 'tok-g' }),
      );

      const result = await loginWithGoogleIdToken('id-token');

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/public/v1/auth/google'),
        expect.objectContaining({ method: 'POST', body: JSON.stringify({ idToken: 'id-token' }) }),
      );
      expect(result.error).toBeNull();
      expect(getSessionToken()).toBe('tok-g');
    });

    it('returns the server code when the email is not an investor', async () => {
      mockFetch.mockResolvedValueOnce(
        jsonResponse(403, { error: 'Investor not found in database', code: 'not_registered' }),
      );

      const result = await loginWithGoogleIdToken('id-token');

      expect(result).toMatchObject({ code: 'not_registered', status: 403 });
      expect(getSessionToken()).toBeNull();
    });

    it('returns an error without throwing when offline', async () => {
      mockFetch.mockRejectedValueOnce(new Error('offline'));

      const result = await loginWithGoogleIdToken('id-token');

      expect(result).toMatchObject({ data: null, error: 'offline', code: null });
    });
  });

  describe('logoutSession', () => {
    it('closes the session on the server and clears the token', async () => {
      storeSessionToken({ token: 'tok-1', email: 'a@b.com' });
      mockFetch.mockResolvedValueOnce(jsonResponse(204, {}));

      await logoutSession();

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/auth/logout'),
        expect.objectContaining({ headers: { Authorization: 'Bearer tok-1' } }),
      );
      expect(getSessionToken()).toBeNull();
    });

    it('clears the token even when offline', async () => {
      storeSessionToken({ token: 'tok-1', email: 'a@b.com' });
      mockFetch.mockRejectedValueOnce(new Error('offline'));

      await logoutSession();

      expect(getSessionToken()).toBeNull();
    });

    it('does not call the server without a token', async () => {
      await logoutSession();

      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('password reset', () => {
    it('requests the reset link', async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(200, { message: 'te enviamos un enlace' }));

      const result = await requestPasswordReset('a@b.com');

      expect(result).toEqual({ message: 'te enviamos un enlace', error: null });
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/auth/password_reset'),
        expect.objectContaining({ body: JSON.stringify({ email: 'a@b.com' }) }),
      );
    });

    it('reports an error asking for the link', async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(429, { error: 'Demasiados intentos' }));

      expect(await requestPasswordReset('a@b.com')).toEqual({
        message: null,
        error: 'Demasiados intentos',
      });
    });

    it('confirms the new password', async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(200, { message: 'Listo' }));

      const result = await confirmPasswordReset('tok', 'nueva123');

      expect(result).toEqual({ success: true, error: null, code: null });
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/auth/password_reset/confirm'),
        expect.objectContaining({
          body: JSON.stringify({ token: 'tok', new_password: 'nueva123' }),
        }),
      );
    });

    it('reports an expired link', async () => {
      mockFetch.mockResolvedValueOnce(
        jsonResponse(422, { error: 'El enlace venció', code: 'invalid_reset_token' }),
      );

      expect(await confirmPasswordReset('tok', 'nueva123')).toEqual({
        success: false,
        error: 'El enlace venció',
        code: 'invalid_reset_token',
      });
    });
  });
});
