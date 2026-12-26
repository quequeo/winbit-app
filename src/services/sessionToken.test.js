import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  clearSessionToken,
  getSessionToken,
  getTokenFor,
  notifySessionExpired,
  onSessionExpired,
  storeSessionToken,
} from './sessionToken';

describe('sessionToken', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
  });

  it('stores the token with its owner email', () => {
    storeSessionToken({
      token: 'abc',
      expiresAt: '2999-01-01T00:00:00Z',
      email: 'Ana@Example.com',
    });

    expect(getSessionToken()).toBe('abc');
    expect(getTokenFor('ana@example.com')).toBe('abc');
    expect(getTokenFor('otro@example.com')).toBeNull();
  });

  it('ignores an expired token', () => {
    storeSessionToken({ token: 'abc', expiresAt: '2000-01-01T00:00:00Z', email: 'a@b.com' });

    expect(getSessionToken()).toBeNull();
  });

  it('ignores broken data and clears the token', () => {
    globalThis.localStorage.setItem('winbit_api_token', '{not json');
    expect(getSessionToken()).toBeNull();

    storeSessionToken({ token: 'abc', email: 'a@b.com' });
    clearSessionToken();
    expect(getSessionToken()).toBeNull();
  });

  it('does not store a token without email', () => {
    storeSessionToken({ token: 'abc' });

    expect(getSessionToken()).toBeNull();
  });

  it('notifies and unsubscribes session-expired listeners', () => {
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);

    notifySessionExpired();
    unsubscribe();
    notifySessionExpired();

    expect(listener).toHaveBeenCalledTimes(1);
  });
});
