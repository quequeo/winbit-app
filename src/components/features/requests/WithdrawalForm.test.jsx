import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WithdrawalForm } from './WithdrawalForm';
import {
  createInvestorRequest,
  getWithdrawalFeePreview,
  getWithdrawalsStatus,
} from '../../../services/api';
import { usePaymentMethods } from '../../../hooks/usePaymentMethods';
import { i18n } from '../../../i18n';

vi.mock('../../../services/api', () => ({
  createInvestorRequest: vi.fn(),
  getWithdrawalFeePreview: vi.fn(),
  getWithdrawalsStatus: vi.fn(),
  WITHDRAWALS_PAUSED_CODE: 'withdrawals_paused',
}));

vi.mock('../../../hooks/usePaymentMethods', () => ({
  usePaymentMethods: vi.fn(),
}));

const MOCK_WITHDRAWAL_METHODS = [
  {
    code: 'CASH_USD',
    name: 'Efectivo USD',
    requiresNetwork: false,
    requiresLemontag: false,
    requiresWalletAddress: false,
  },
  {
    code: 'USDT',
    name: 'USDT',
    requiresNetwork: true,
    requiresLemontag: false,
    requiresWalletAddress: true,
  },
  {
    code: 'USDC',
    name: 'USDC',
    requiresNetwork: true,
    requiresLemontag: false,
    requiresWalletAddress: true,
  },
  {
    code: 'LEMON_CASH',
    name: 'Lemon Cash',
    requiresNetwork: false,
    requiresLemontag: true,
    requiresWalletAddress: false,
  },
];

const renderWithQuery = (ui) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
};

const defaultPreview = {
  data: {
    withdrawalAmount: 50,
    feeAmount: 0,
    feePercentage: 30,
    realizedProfit: 0,
    pendingProfit: 0,
    hasFee: false,
  },
  error: null,
};

const previewWithFee = {
  data: {
    withdrawalAmount: 50,
    feeAmount: 15,
    feePercentage: 30,
    realizedProfit: 50,
    pendingProfit: 100,
    hasFee: true,
  },
  error: null,
};

const selectWithdrawalMethod = (label) => {
  fireEvent.click(screen.getByLabelText(/Método/i));
  fireEvent.click(screen.getByRole('option', { name: label }));
};

describe('WithdrawalForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getWithdrawalsStatus.mockResolvedValue({ data: { paused: false, message: null }, error: null });
    usePaymentMethods.mockReturnValue({
      paymentMethods: MOCK_WITHDRAWAL_METHODS,
      loading: false,
      error: null,
    });
  });

  it('renders English strings when language is en', async () => {
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    renderWithQuery(<WithdrawalForm userEmail="t@e.com" currentBalance={100} />);

    expect(screen.getAllByText('Request withdrawal').length).toBeGreaterThan(0);
    expect(screen.getByText('Withdrawal type')).toBeInTheDocument();

    const amountInput = screen.getByLabelText(/Amount/);
    expect(amountInput).toHaveAttribute('placeholder', '1.000,00');

    expect(screen.getByRole('button', { name: 'Request withdrawal' })).toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage('es');
    });
  });

  it('validates partial amount without calling the API', async () => {
    await act(async () => {
      await i18n.changeLanguage('es');
    });
    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );
    fireEvent.submit(container.querySelector('form'));
    expect(await screen.findByText('Ingresa un monto válido')).toBeInTheDocument();
    expect(getWithdrawalFeePreview).not.toHaveBeenCalled();
  });

  it('validates amount cannot exceed balance without calling the API', async () => {
    await i18n.changeLanguage('es');
    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );
    const amountInput = screen.getByLabelText(/Monto/);
    fireEvent.change(amountInput, { target: { value: '200' } });
    fireEvent.submit(container.querySelector('form'));
    expect(
      await screen.findByText('El monto supera el capital disponible para retiro'),
    ).toBeInTheDocument();
    expect(getWithdrawalFeePreview).not.toHaveBeenCalled();
  });

  it('shows confirmation modal with no-fee message when no trading fee applies', async () => {
    getWithdrawalFeePreview.mockResolvedValueOnce(defaultPreview);

    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );

    selectWithdrawalMethod(/Efectivo USD/i);

    const amountInput = screen.getByLabelText(/Monto/);
    fireEvent.change(amountInput, { target: { value: '50' } });
    fireEvent.submit(container.querySelector('form'));

    await waitFor(() => {
      expect(screen.getByText('Confirmar retiro')).toBeInTheDocument();
    });

    expect(
      screen.getByText('No hay comisión de gestión aplicable a este retiro.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar solicitud' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
  });

  it('shows confirmation modal with fee breakdown when trading fee applies', async () => {
    getWithdrawalFeePreview.mockResolvedValueOnce(previewWithFee);

    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );

    selectWithdrawalMethod(/Efectivo USD/i);

    const amountInput = screen.getByLabelText(/Monto/);
    fireEvent.change(amountInput, { target: { value: '50' } });
    fireEvent.submit(container.querySelector('form'));

    await waitFor(() => {
      expect(screen.getByText('Confirmar retiro')).toBeInTheDocument();
    });

    expect(screen.getByText(/Comisión de gestión \(30%\)/)).toBeInTheDocument();
    expect(screen.getByText('Total debitado del portfolio')).toBeInTheDocument();
  });

  it('cancelling the confirm modal does not submit the request', async () => {
    getWithdrawalFeePreview.mockResolvedValueOnce(defaultPreview);

    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );

    selectWithdrawalMethod(/Efectivo USD/i);

    const amountInput = screen.getByLabelText(/Monto/);
    fireEvent.change(amountInput, { target: { value: '50' } });
    fireEvent.submit(container.querySelector('form'));

    await waitFor(() => {
      expect(screen.getByText('Confirmar retiro')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => {
      expect(screen.queryByText('Confirmar retiro')).not.toBeInTheDocument();
    });

    expect(createInvestorRequest).not.toHaveBeenCalled();
  });

  it('submits request and shows success modal after confirm', async () => {
    getWithdrawalFeePreview.mockResolvedValueOnce(defaultPreview);
    createInvestorRequest.mockResolvedValueOnce({ data: { id: 1 }, error: null });

    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );

    selectWithdrawalMethod(/Efectivo USD/i);

    const amountInput = screen.getByLabelText(/Monto/);
    fireEvent.change(amountInput, { target: { value: '50' } });
    fireEvent.submit(container.querySelector('form'));

    await waitFor(() => {
      expect(screen.getByText('Confirmar retiro')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar solicitud' }));

    await waitFor(() => {
      expect(createInvestorRequest).toHaveBeenCalledWith({
        email: 't@e.com',
        type: 'WITHDRAWAL',
        amount: 50,
        method: 'CASH_USD',
        network: null,
        walletAddress: null,
        lemontag: null,
      });
    });

    expect(await screen.findByText('Retiro solicitado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Aceptar/i })).toBeInTheDocument();
  });

  it('shows the paused notice and disables the button when withdrawals are paused', async () => {
    await i18n.changeLanguage('es');
    getWithdrawalsStatus.mockResolvedValue({
      data: { paused: true, message: 'pausados' },
      error: null,
    });

    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );

    expect(
      await screen.findByText(
        'Los retiros están pausados momentáneamente por una revisión de seguridad. Tus fondos están a salvo. Te avisamos apenas se reanuden.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Solicitar retiro' })).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Monto/), { target: { value: '50' } });
    fireEvent.submit(container.querySelector('form'));
    expect(getWithdrawalFeePreview).not.toHaveBeenCalled();
  });

  it('shows the paused notice when the server rejects the withdrawal because of the pause', async () => {
    await i18n.changeLanguage('es');
    getWithdrawalFeePreview.mockResolvedValueOnce(defaultPreview);
    createInvestorRequest.mockResolvedValueOnce({
      data: null,
      error: 'Los retiros están pausados',
      code: 'withdrawals_paused',
    });

    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );

    selectWithdrawalMethod(/Efectivo USD/i);
    fireEvent.change(screen.getByLabelText(/Monto/), { target: { value: '50' } });
    fireEvent.submit(container.querySelector('form'));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar solicitud' }));

    expect(await screen.findByText('Retiros pausados')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Solicitar retiro' })).toBeDisabled();
  });

  it('submits full withdrawal after confirm', async () => {
    getWithdrawalFeePreview.mockResolvedValueOnce(defaultPreview);
    createInvestorRequest.mockResolvedValueOnce({ data: { id: 1 }, error: null });

    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );

    selectWithdrawalMethod(/Efectivo USD/i);
    fireEvent.click(screen.getByRole('button', { name: 'Total' }));
    expect(screen.queryByLabelText(/Monto/)).not.toBeInTheDocument();

    fireEvent.submit(container.querySelector('form'));

    await waitFor(() => {
      expect(screen.getByText('Confirmar retiro')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar solicitud' }));

    await waitFor(() => {
      expect(createInvestorRequest).toHaveBeenCalled();
    });

    expect(await screen.findByText('Retiro solicitado')).toBeInTheDocument();
  });

  it('shows error when createInvestorRequest fails (after confirm)', async () => {
    getWithdrawalFeePreview.mockResolvedValueOnce(defaultPreview);
    createInvestorRequest.mockResolvedValueOnce({ data: null, error: 'Nope' });

    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );

    selectWithdrawalMethod(/Efectivo USD/i);

    const amountInput = screen.getByLabelText(/Monto/);
    fireEvent.change(amountInput, { target: { value: '10' } });
    fireEvent.submit(container.querySelector('form'));

    await waitFor(() => {
      expect(screen.getByText('Confirmar retiro')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar solicitud' }));

    expect(await screen.findByText('Nope')).toBeInTheDocument();
  });

  it('shows error when getWithdrawalFeePreview fails', async () => {
    getWithdrawalFeePreview.mockResolvedValueOnce({ data: null, error: 'Error de red' });

    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );

    selectWithdrawalMethod(/Efectivo USD/i);

    const amountInput = screen.getByLabelText(/Monto/);
    fireEvent.change(amountInput, { target: { value: '10' } });
    fireEvent.submit(container.querySelector('form'));

    expect(await screen.findByText('Error de red')).toBeInTheDocument();
    expect(screen.queryByText('Confirmar retiro')).not.toBeInTheDocument();
  });

  it('shows network and wallet fields when USDT is selected', async () => {
    renderWithQuery(<WithdrawalForm userEmail="t@e.com" currentBalance={100} />);

    expect(screen.getByText('Red')).toBeInTheDocument();
    expect(screen.getByText('Dirección de wallet')).toBeInTheDocument();
    expect(
      screen.getByText(/Verifica siempre la dirección y la red antes de confirmar/),
    ).toBeInTheDocument();
  });

  it('validates missing network when method is USDT', async () => {
    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );

    const amountInput = screen.getByLabelText(/Monto/);
    fireEvent.change(amountInput, { target: { value: '50' } });
    fireEvent.submit(container.querySelector('form'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Selecciona una red');
    expect(getWithdrawalFeePreview).not.toHaveBeenCalled();
  });

  it('validates missing wallet address when method is USDT', async () => {
    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );

    const amountInput = screen.getByLabelText(/Monto/);
    fireEvent.change(amountInput, { target: { value: '50' } });

    const networkButton = screen.getByLabelText(/Red/);
    fireEvent.click(networkButton);
    fireEvent.click(screen.getByRole('option', { name: /BEP20/i }));

    fireEvent.submit(container.querySelector('form'));

    expect(await screen.findByText('Ingresa la dirección de wallet')).toBeInTheDocument();
    expect(getWithdrawalFeePreview).not.toHaveBeenCalled();
  });

  it('submits USDT withdrawal with network and walletAddress', async () => {
    getWithdrawalFeePreview.mockResolvedValueOnce(defaultPreview);
    createInvestorRequest.mockResolvedValueOnce({ data: { id: 1 }, error: null });

    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );

    const amountInput = screen.getByLabelText(/Monto/);
    fireEvent.change(amountInput, { target: { value: '50' } });

    const networkButton = screen.getByLabelText(/Red/);
    fireEvent.click(networkButton);
    fireEvent.click(screen.getByRole('option', { name: /TRC20/i }));

    const walletInput = screen.getByLabelText(/Dirección de wallet/);
    fireEvent.change(walletInput, { target: { value: 'TXyz123abc456def' } });

    fireEvent.submit(container.querySelector('form'));

    await waitFor(() => {
      expect(screen.getByText('Confirmar retiro')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar solicitud' }));

    await waitFor(() => {
      expect(createInvestorRequest).toHaveBeenCalledWith({
        email: 't@e.com',
        type: 'WITHDRAWAL',
        amount: 50,
        method: 'USDT',
        network: 'TRC20',
        walletAddress: 'TXyz123abc456def',
        lemontag: null,
      });
    });

    expect(await screen.findByText('Retiro solicitado')).toBeInTheDocument();
  });

  it('expands CRYPTO into USDT and USDC options', async () => {
    usePaymentMethods.mockReturnValue({
      paymentMethods: [
        {
          code: 'CRYPTO',
          name: 'Criptomonedas',
          requiresNetwork: true,
          requiresLemontag: false,
          requiresWalletAddress: true,
        },
        {
          code: 'CASH_USD',
          name: 'Efectivo USD',
          requiresNetwork: false,
          requiresLemontag: false,
          requiresWalletAddress: false,
        },
      ],
      loading: false,
      error: null,
    });

    renderWithQuery(<WithdrawalForm userEmail="t@e.com" currentBalance={100} />);

    const methodButton = screen.getByLabelText(/Método/);
    fireEvent.click(methodButton);

    expect(screen.getByRole('option', { name: 'USDT' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'USDC' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Cripto/i })).not.toBeInTheDocument();
  });

  it('shows lemontag field when LEMON_CASH is selected', async () => {
    renderWithQuery(<WithdrawalForm userEmail="t@e.com" currentBalance={100} />);

    const methodButton = screen.getByLabelText(/Método/);
    fireEvent.click(methodButton);
    fireEvent.click(screen.getByRole('option', { name: /Lemon Cash/i }));

    expect(screen.getByLabelText(/Lemontag/i)).toBeInTheDocument();
  });

  it('validates missing lemontag when method is LEMON_CASH', async () => {
    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );

    const methodButton = screen.getByLabelText(/Método/);
    fireEvent.click(methodButton);
    fireEvent.click(screen.getByRole('option', { name: /Lemon Cash/i }));

    fireEvent.change(screen.getByLabelText(/Monto/), { target: { value: '50' } });
    fireEvent.submit(container.querySelector('form'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Lemontag/i);
    expect(getWithdrawalFeePreview).not.toHaveBeenCalled();
  });

  it('submits LEMON_CASH withdrawal with lemontag', async () => {
    getWithdrawalFeePreview.mockResolvedValueOnce(defaultPreview);
    createInvestorRequest.mockResolvedValueOnce({ data: { id: 1 }, error: null });

    const { container } = renderWithQuery(
      <WithdrawalForm userEmail="t@e.com" currentBalance={100} />,
    );

    const methodButton = screen.getByLabelText(/Método/);
    fireEvent.click(methodButton);
    fireEvent.click(screen.getByRole('option', { name: /Lemon Cash/i }));

    fireEvent.change(screen.getByLabelText(/Monto/), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText(/Lemontag/i), { target: { value: '$miusuario' } });

    fireEvent.submit(container.querySelector('form'));

    await waitFor(() => {
      expect(screen.getByText('Confirmar retiro')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar solicitud' }));

    await waitFor(() => {
      expect(createInvestorRequest).toHaveBeenCalledWith({
        email: 't@e.com',
        type: 'WITHDRAWAL',
        amount: 50,
        method: 'LEMON_CASH',
        network: null,
        walletAddress: null,
        lemontag: '$miusuario',
      });
    });

    expect(await screen.findByText('Retiro solicitado')).toBeInTheDocument();
  });

  describe('correcting a pending request', () => {
    const correction = {
      id: 'request_9a8b-uuid',
      movement: 'WITHDRAWAL',
      amount: 80,
      status: 'PENDING',
      date: '2026-11-03T12:00:00Z',
      method: 'USDT',
      network: 'TRC20',
      walletAddress: 'TXoriginal',
      lemontag: null,
    };

    it('prefills the original values and shows the correction note', () => {
      renderWithQuery(
        <WithdrawalForm userEmail="t@e.com" currentBalance={100} correction={correction} />,
      );

      expect(screen.getByTestId('request-correction-note')).toHaveTextContent(
        'Estás corrigiendo la solicitud de retiro de USD 80,00 del 3 Nov 2026.',
      );
      expect(screen.getByLabelText(/Monto/)).toHaveValue(80);
      expect(screen.getByLabelText(/Método/)).toHaveTextContent('USDT');
      expect(screen.getByLabelText(/Red/)).toHaveTextContent(/TRC20/);
      expect(screen.getByLabelText(/Dirección de wallet/)).toHaveValue('TXoriginal');
      expect(screen.getByRole('button', { name: /Enviar corrección/ })).toBeInTheDocument();
    });

    it('submits with replacesRequestId and reports the correction instead of the new-request modal', async () => {
      getWithdrawalFeePreview.mockResolvedValueOnce(defaultPreview);
      createInvestorRequest.mockResolvedValueOnce({ data: { id: 'new-uuid' }, error: null });
      const onCorrectionDone = vi.fn();

      const { container } = renderWithQuery(
        <WithdrawalForm
          userEmail="t@e.com"
          currentBalance={100}
          correction={correction}
          onCorrectionDone={onCorrectionDone}
        />,
      );

      fireEvent.change(screen.getByLabelText(/Monto/), { target: { value: '60' } });
      fireEvent.submit(container.querySelector('form'));

      await waitFor(() => {
        expect(screen.getByText('Confirmar retiro')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar solicitud' }));

      await waitFor(() => {
        expect(createInvestorRequest).toHaveBeenCalledWith({
          email: 't@e.com',
          type: 'WITHDRAWAL',
          amount: 60,
          method: 'USDT',
          network: 'TRC20',
          walletAddress: 'TXoriginal',
          lemontag: null,
          replacesRequestId: '9a8b-uuid',
        });
      });
      await waitFor(() =>
        expect(onCorrectionDone).toHaveBeenCalledWith({
          amount: 60,
          request: { id: 'new-uuid' },
        }),
      );
      expect(screen.queryByText('Retiro solicitado')).not.toBeInTheDocument();
    });

    it('shows the backend message when the original was already processed', async () => {
      getWithdrawalFeePreview.mockResolvedValueOnce(defaultPreview);
      createInvestorRequest.mockResolvedValueOnce({
        data: null,
        error: 'La solicitud original ya fue procesada y no se puede corregir',
      });
      const onCorrectionDone = vi.fn();

      const { container } = renderWithQuery(
        <WithdrawalForm
          userEmail="t@e.com"
          currentBalance={100}
          correction={correction}
          onCorrectionDone={onCorrectionDone}
        />,
      );

      fireEvent.submit(container.querySelector('form'));
      await waitFor(() => {
        expect(screen.getByText('Confirmar retiro')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar solicitud' }));

      expect(
        await screen.findByText('La solicitud original ya fue procesada y no se puede corregir'),
      ).toBeInTheDocument();
      expect(onCorrectionDone).not.toHaveBeenCalled();
    });

    it('calls onCorrectionDismiss from the note', () => {
      const onCorrectionDismiss = vi.fn();
      renderWithQuery(
        <WithdrawalForm
          userEmail="t@e.com"
          currentBalance={100}
          correction={correction}
          onCorrectionDismiss={onCorrectionDismiss}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Descartar corrección' }));
      expect(onCorrectionDismiss).toHaveBeenCalled();
    });
  });
});
