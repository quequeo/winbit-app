import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ResetPasswordPage } from './ResetPasswordPage';
import { confirmPasswordReset } from '../services/api';

vi.mock('../services/api', () => ({
  confirmPasswordReset: vi.fn(),
}));

const renderWithToken = (token) => {
  window.history.pushState({}, '', token ? `/reset-password?token=${token}` : '/reset-password');
  return render(
    <MemoryRouter>
      <ResetPasswordPage />
    </MemoryRouter>,
  );
};

const fillAndSubmit = (password, confirm = password) => {
  fireEvent.change(screen.getByPlaceholderText('Nueva contraseña'), {
    target: { value: password },
  });
  fireEvent.change(screen.getByPlaceholderText('Confirmar nueva contraseña'), {
    target: { value: confirm },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
};

describe('ResetPasswordPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    window.history.pushState({}, '', '/');
  });

  it('saves the new password with the token of the link and removes it from the address bar', async () => {
    confirmPasswordReset.mockResolvedValueOnce({ success: true, error: null, code: null });

    renderWithToken('abc123');
    expect(window.location.search).toBe('');
    fillAndSubmit('nueva123');

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Listo, ya podés ingresar con tu nueva contraseña.',
    );
    expect(confirmPasswordReset).toHaveBeenCalledWith('abc123', 'nueva123');
    expect(screen.getByRole('link', { name: 'Ir a ingresar' })).toHaveAttribute('href', '/login');
  });

  it('explains when the link expired or was already used', async () => {
    confirmPasswordReset.mockResolvedValueOnce({
      success: false,
      error: 'x',
      code: 'invalid_reset_token',
    });

    renderWithToken('abc123');
    fillAndSubmit('nueva123');

    expect(await screen.findByRole('alert')).toHaveTextContent('El enlace venció o ya se usó');
  });

  it('checks that both passwords match before sending', () => {
    renderWithToken('abc123');
    fillAndSubmit('nueva123', 'otra1234');

    expect(screen.getByRole('alert')).toHaveTextContent('Las contraseñas no coinciden.');
    expect(confirmPasswordReset).not.toHaveBeenCalled();
  });

  it('checks the minimum length', () => {
    renderWithToken('abc123');
    fillAndSubmit('123');

    expect(screen.getByRole('alert')).toHaveTextContent('al menos 6 caracteres');
    expect(confirmPasswordReset).not.toHaveBeenCalled();
  });

  it('shows the invalid link message without a token', () => {
    renderWithToken(null);

    expect(screen.getByRole('alert')).toHaveTextContent('El enlace venció o ya se usó');
    expect(screen.queryByRole('button', { name: 'Guardar contraseña' })).not.toBeInTheDocument();
  });
});
