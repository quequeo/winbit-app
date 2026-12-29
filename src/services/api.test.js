import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getInvestorData,
  getInvestorHistory,
  getWallets,
  getDepositOptions,
  getPaymentMethods,
  getWithdrawalFeePreview,
  createInvestorRequest,
  cancelInvestorRequest,
  validateInvestor,
  changeInvestorPassword,
  loginWithEmailPassword,
  downloadInvestorMonthlyReport,
  getWithdrawalsStatus,
  WITHDRAWALS_PAUSED_CODE,
} from './api';

// Mock fetch globally
const mockFetch = vi.fn();
global.fetch = mockFetch;

describe('api service', () => {
  beforeEach(() => {
    mockFetch.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getInvestorData', () => {
    it('returns investor data successfully', async () => {
      const mockData = {
        data: {
          investor: {
            email: 'test@example.com',
            name: 'Test User',
          },
          portfolio: {
            current_balance: 10000,
            total_invested: 8000,
            accumulated_return_usd: 2000,
            accumulated_return_percent: 25,
            annual_return_usd: 1500,
            annual_return_percent: 18.75,
            last_updated: '2024-01-01T00:00:00.000Z',
          },
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => mockData,
      });

      const result = await getInvestorData('test@example.com');
      expect(result.data).toBeDefined();
      expect(result.error).toBeNull();
      expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('test%40example.com'));
    });

    it('returns error when fetch fails', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'));

      const result = await getInvestorData('test@example.com');
      expect(result.data).toBeNull();
      expect(result.error).toBe('Network error');
    });

    it('returns error when response json is invalid', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => {
          throw new Error('Invalid JSON');
        },
      });

      const result = await getInvestorData('test@example.com');
      expect(result.data).toBeNull();
      expect(result.error).toBe('Invalid JSON');
    });

    it('derives total return from balance when accumulated return is 0', async () => {
      const mockData = {
        data: {
          investor: {
            email: 'test@example.com',
            name: 'Test User',
          },
          portfolio: {
            currentBalance: 10171,
            totalInvested: 10000,
            accumulatedReturnUSD: 0,
            accumulatedReturnPercent: 0,
            annualReturnUSD: 0,
            annualReturnPercent: 0,
            updatedAt: '2024-01-01T00:00:00.000Z',
          },
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => mockData,
      });

      const result = await getInvestorData('test@example.com');
      expect(result.error).toBeNull();
      // When legacy accumulated return is 0, we derive strategyReturnAll from balance - totalInvested.
      expect(result.data.strategyReturnAllUsd).toBeCloseTo(171, 5);
      expect(result.data.strategyReturnAllPct).toBeCloseTo(1.71, 2);
    });
    it('returns error when response is not ok', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: 'Server error' }),
      });

      const result = await getInvestorData('test@example.com');
      expect(result.data).toBeNull();
      expect(result.error).toContain('500');
    });

    it('returns error when investor not found (404)', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
      });

      const result = await getInvestorData('test@example.com');
      expect(result.data).toBeNull();
      expect(result.error).toBe('Investor not found in database');
    });

    it('returns error when investor inactive (403)', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 403,
      });

      const result = await getInvestorData('test@example.com');
      expect(result.data).toBeNull();
      expect(result.error).toBe('Investor account is not active');
    });

    it('returns error when email is empty', async () => {
      const result = await getInvestorData('');
      expect(result.data).toBeNull();
      expect(result.error).toBe('Email is required');
    });

    it('uses api strategy return when provided', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            investor: { email: 'test@example.com', name: 'Test' },
            portfolio: {
              currentBalance: 12000,
              totalInvested: 10000,
              strategyReturnAllUSD: 2500,
              strategyReturnAllPercent: 25,
              strategyReturnYtdUSD: 500,
              strategyReturnYtdPercent: 5,
              updatedAt: '2024-01-01T00:00:00.000Z',
            },
          },
        }),
      });

      const result = await getInvestorData('test@example.com');
      expect(result.data.strategyReturnAllUsd).toBe(2500);
      expect(result.data.strategyReturnAllPct).toBe(25);
      expect(result.data.strategyReturnAllNetUsd).toBe(2500);
      expect(result.data.netContributedUsd).toBe(10000);
      expect(result.data.monthReturnNetUsd).toBeNull();
    });

    it('maps the capital available to withdraw from the backend', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            investor: { email: 'test@example.com', name: 'Test' },
            portfolio: {
              currentBalance: 10100,
              totalInvested: 10000,
              availableToWithdrawUSD: 9898,
            },
          },
        }),
      });

      const result = await getInvestorData('test@example.com');
      expect(result.data.balance).toBe(10100);
      expect(result.data.availableToWithdrawUsd).toBe(9898);
    });

    it('maps the net figures of the monthly report', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            investor: { email: 'test@example.com', name: 'Test' },
            portfolio: {
              currentBalance: 12000,
              totalInvested: 10000,
              netContributedUSD: 9500,
              monthReturnNetUSD: 120,
              monthReturnNetPercent: 1.01,
              strategyReturnAllUSD: 2500,
              strategyReturnAllPercent: 25,
              strategyReturnAllNetUSD: 2400,
              strategyReturnAllNetPercent: 24,
              strategyReturnYtdUSD: 500,
              strategyReturnYtdPercent: 5,
              strategyReturnYtdNetUSD: 450,
              strategyReturnYtdNetPercent: 4.5,
              updatedAt: '2024-01-01T00:00:00.000Z',
            },
          },
        }),
      });

      const result = await getInvestorData('test@example.com');
      expect(result.data.netContributedUsd).toBe(9500);
      expect(result.data.monthReturnNetUsd).toBe(120);
      expect(result.data.monthReturnNetPct).toBe(1.01);
      expect(result.data.strategyReturnAllNetUsd).toBe(2400);
      expect(result.data.strategyReturnYtdNetPct).toBe(4.5);
    });

    it('encodes email correctly in URL', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: {} }),
      });

      await getInvestorData('user+test@example.com');
      expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('user%2Btest%40example.com'));
    });
  });

  describe('getInvestorHistory', () => {
    it('returns history data successfully', async () => {
      const mockData = {
        data: [
          {
            code: '008',
            date: '2024-01-01T00:00:00.000Z',
            type: 'DEPOSITO',
            amount: 1000,
            status: 'COMPLETED',
          },
        ],
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => mockData,
      });

      const result = await getInvestorHistory('test@example.com');
      expect(result.data).toBeDefined();
      expect(result.data).toHaveLength(1);
      expect(result.error).toBeNull();
    });

    it('returns error when fetch fails', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'));

      const result = await getInvestorHistory('test@example.com');
      expect(result.data).toBeNull();
      expect(result.error).toBe('Network error');
    });

    it('returns error when response is not ok', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: 'Server error' }),
      });

      const result = await getInvestorHistory('test@example.com');
      expect(result.data).toBeNull();
      expect(result.error).toContain('API Error: 500');
    });

    it('returns error when investor not found (404)', async () => {
      mockFetch.mockResolvedValueOnce({ ok: false, status: 404 });

      const result = await getInvestorHistory('test@example.com');
      expect(result.data).toBeNull();
      expect(result.error).toBe('Investor not found in database');
    });

    it('returns error when investor inactive (403)', async () => {
      mockFetch.mockResolvedValueOnce({ ok: false, status: 403 });

      const result = await getInvestorHistory('test@example.com');
      expect(result.data).toBeNull();
      expect(result.error).toBe('Investor account is not active');
    });

    it('returns error when email is empty', async () => {
      const result = await getInvestorHistory('');
      expect(result.data).toBeNull();
      expect(result.error).toBe('Email is required');
    });

    it('keeps request fields used to correct a request, and CANCELLED status as is', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: [
            {
              id: 'request_8f3c2a10-1111-4c4c-9d9d-000000000001',
              date: '2026-11-01T12:00:00.000Z',
              event: 'WITHDRAWAL',
              amount: 500,
              status: 'CANCELLED',
              method: 'USDT',
              network: 'TRC20',
              walletAddress: 'TXabc',
              lemontag: null,
              cancelledAt: '2026-11-02T10:00:00.000Z',
            },
          ],
        }),
      });

      const result = await getInvestorHistory('test@example.com');
      expect(result.data[0]).toEqual(
        expect.objectContaining({
          id: 'request_8f3c2a10-1111-4c4c-9d9d-000000000001',
          movement: 'WITHDRAWAL',
          status: 'CANCELLED',
          method: 'USDT',
          network: 'TRC20',
          walletAddress: 'TXabc',
          lemontag: null,
          cancelledAt: '2026-11-02T10:00:00.000Z',
        }),
      );
    });
  });

  describe('cancelInvestorRequest', () => {
    const uuid = '8f3c2a10-1111-4c4c-9d9d-000000000001';

    it('posts the email to the cancel endpoint and returns the request', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: { id: uuid, status: 'CANCELLED' } }),
      });

      const result = await cancelInvestorRequest('test@example.com', uuid);

      expect(result).toEqual({ data: { id: uuid, status: 'CANCELLED' }, error: null, status: 200 });
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringMatching(new RegExp(`/api/public/v1/requests/${uuid}/cancel$`)),
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'test@example.com' }),
        }),
      );
    });

    it('strips the request_ prefix of history ids and sends the bare UUID', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: { id: uuid, status: 'CANCELLED' } }),
      });

      await cancelInvestorRequest('test@example.com', `request_${uuid}`);

      const [url] = mockFetch.mock.calls[0];
      expect(url).toMatch(new RegExp(`/requests/${uuid}/cancel$`));
      expect(url).not.toContain('request_');
    });

    it('returns the backend message and status 422 when the request was already processed', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 422,
        json: async () => ({ error: 'La solicitud ya fue procesada y no se puede cancelar' }),
      });

      const result = await cancelInvestorRequest('test@example.com', uuid);
      expect(result).toEqual({
        data: null,
        error: 'La solicitud ya fue procesada y no se puede cancelar',
        status: 422,
      });
    });

    it('returns status 404 when the request does not exist', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({ error: 'Request not found' }),
      });

      const result = await cancelInvestorRequest('test@example.com', uuid);
      expect(result).toEqual({ data: null, error: 'Request not found', status: 404 });
    });

    it('returns an error without calling the API when email or id are missing', async () => {
      expect((await cancelInvestorRequest('', uuid)).error).toBe('Email is required');
      expect((await cancelInvestorRequest('test@example.com', '')).error).toBe(
        'Request id is required',
      );
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('returns the network error message', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'));
      const result = await cancelInvestorRequest('test@example.com', uuid);
      expect(result).toEqual({ data: null, error: 'Network error', status: null });
    });
  });

  describe('getWallets', () => {
    it('returns wallets data successfully', async () => {
      const mockData = {
        data: [
          {
            network: 'USDT-TRC20',
            address: 'TXYZabc123',
            icon: '₮',
          },
        ],
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => mockData,
      });

      const result = await getWallets();
      expect(result.data).toBeDefined();
      expect(result.data).toHaveLength(1);
      expect(result.error).toBeNull();
    });

    it('returns error when fetch fails', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'));

      const result = await getWallets();
      expect(result.data).toBeNull();
      expect(result.error).toBe('Network error');
    });

    it('returns error when response is not ok', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: 'Server error' }),
      });

      const result = await getWallets();
      expect(result.data).toBeNull();
      expect(result.error).toContain('500');
    });
  });

  describe('createInvestorRequest', () => {
    it('creates deposit request successfully', async () => {
      const mockData = {
        data: {
          id: 1,
          request_type: 'DEPOSITO',
          status: 'PENDING',
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => mockData,
      });

      const requestData = {
        investorEmail: 'test@example.com',
        requestType: 'DEPOSITO',
        amount: 1000,
        method: 'CRYPTO',
        walletType: 'USDT-TRC20',
        transactionHash: 'abc123',
      };

      const result = await createInvestorRequest(requestData);
      expect(result.data).toBeDefined();
      expect(result.error).toBeNull();
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/public/v1/requests'),
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
          }),
        }),
      );
    });

    it('creates withdrawal request successfully', async () => {
      const mockData = {
        data: {
          id: 2,
          request_type: 'RETIRO',
          status: 'PENDING',
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => mockData,
      });

      const requestData = {
        investorEmail: 'test@example.com',
        requestType: 'RETIRO',
        amount: 500,
        method: 'BANK',
        withdrawalType: 'TOTAL',
      };

      const result = await createInvestorRequest(requestData);
      expect(result.data).toBeDefined();
      expect(result.error).toBeNull();
    });

    it('returns error when fetch fails', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'));

      const result = await createInvestorRequest({
        investorEmail: 'test@example.com',
        requestType: 'DEPOSITO',
        amount: 1000,
      });

      expect(result.data).toBeNull();
      expect(result.error).toBe('Network error');
    });

    it('returns error when response is not ok', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ error: 'Invalid request' }),
      });

      const result = await createInvestorRequest({
        investorEmail: 'test@example.com',
        requestType: 'DEPOSITO',
        amount: 1000,
      });

      expect(result.data).toBeNull();
      expect(result.error).toContain('Invalid request');
    });

    it('returns the server code when withdrawals are paused', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 423,
        json: async () => ({ error: 'Los retiros están pausados', code: 'withdrawals_paused' }),
      });

      const result = await createInvestorRequest({
        email: 'test@example.com',
        type: 'WITHDRAWAL',
        amount: 100,
      });

      expect(result.data).toBeNull();
      expect(result.code).toBe(WITHDRAWALS_PAUSED_CODE);
      expect(result.error).toBe('Los retiros están pausados');
    });

    it('sends replacesRequestId as the bare UUID when correcting a request', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ data: { id: 'new-uuid', status: 'PENDING' } }),
      });

      await createInvestorRequest({
        email: 'test@example.com',
        type: 'WITHDRAWAL',
        amount: 300,
        method: 'USDT',
        replacesRequestId: 'request_old-uuid',
      });

      const body = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(body.replacesRequestId).toBe('old-uuid');
      expect(body).toEqual(expect.objectContaining({ type: 'WITHDRAWAL', amount: 300 }));
    });

    it('leaves replacesRequestId out of new requests', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ data: { id: 'new-uuid', status: 'PENDING' } }),
      });

      await createInvestorRequest({ email: 'test@example.com', type: 'DEPOSIT', amount: 100 });

      const body = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(body).not.toHaveProperty('replacesRequestId');
    });

    it('returns the 422 message when the original request was already processed', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 422,
        json: async () => ({
          error: 'La solicitud original ya fue procesada y no se puede corregir',
        }),
      });

      const result = await createInvestorRequest({
        email: 'test@example.com',
        type: 'DEPOSIT',
        amount: 100,
        replacesRequestId: 'old-uuid',
      });
      expect(result).toEqual({
        data: null,
        error: 'La solicitud original ya fue procesada y no se puede corregir',
        code: null,
      });
    });
  });

  describe('getWithdrawalsStatus', () => {
    it('returns the pause state', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: { paused: true, message: 'pausados' } }),
      });

      const result = await getWithdrawalsStatus();

      expect(result).toEqual({ data: { paused: true, message: 'pausados' }, error: null });
      expect(mockFetch.mock.calls[0][0]).toContain('/api/public/v1/withdrawals/status');
    });

    it('returns an error when the server fails', async () => {
      mockFetch.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });

      const result = await getWithdrawalsStatus();

      expect(result.data).toBeNull();
      expect(result.error).toBe('API Error: 500');
    });
  });

  describe('validateInvestor', () => {
    it('validates investor successfully', async () => {
      const mockData = {
        data: {
          investor: {
            email: 'test@example.com',
            is_active: true,
          },
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => mockData,
      });

      const result = await validateInvestor('test@example.com');
      expect(result.valid).toBe(true);
      expect(result.investor).toBeDefined();
      expect(result.error).toBeNull();
    });

    it('returns error when investor not found (404)', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({ error: 'Not found' }),
      });

      const result = await validateInvestor('notfound@example.com');
      expect(result.valid).toBe(false);
      expect(result.investor).toBeNull();
      expect(result.error).toBe('Investor not found in database');
    });

    it('returns error when investor is inactive (403)', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({ error: 'Forbidden' }),
      });

      const result = await validateInvestor('inactive@example.com');
      expect(result.valid).toBe(false);
      expect(result.investor).toBeNull();
      expect(result.error).toBe('Investor account is not active');
    });

    it('returns error when other error occurs', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: 'Server error' }),
      });

      const result = await validateInvestor('test@example.com');
      expect(result.valid).toBe(false);
      expect(result.investor).toBeNull();
      expect(result.error).toBeDefined();
      consoleSpy.mockRestore();
    });

    it('returns error when email is empty', async () => {
      const result = await validateInvestor('');
      expect(result.valid).toBe(false);
      expect(result.investor).toBeNull();
      expect(result.error).toBe('Email is required');
    });

    it('returns error when fetch throws exception', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'));

      const result = await validateInvestor('test@example.com');
      expect(result.valid).toBe(false);
      expect(result.investor).toBeNull();
      expect(result.error).toBe('Network error');
    });

    it('encodes email correctly in validation URL', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: { investor: {} } }),
      });

      await validateInvestor('user+test@example.com');
      const callArgs = mockFetch.mock.calls[0][0];
      expect(callArgs).toContain('user%2Btest%40example.com');
    });
  });

  describe('getDepositOptions', () => {
    it('returns deposit options successfully', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: [{ id: 1, label: 'USDT TRC20' }] }),
      });

      const result = await getDepositOptions();
      expect(result.data).toHaveLength(1);
      expect(result.error).toBeNull();
    });

    it('returns error when fetch fails', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'));

      const result = await getDepositOptions();
      expect(result.data).toBeNull();
      expect(result.error).toBe('Network error');
    });

    it('returns error when response is not ok', async () => {
      mockFetch.mockResolvedValueOnce({ ok: false, status: 500 });

      const result = await getDepositOptions();
      expect(result.data).toBeNull();
      expect(result.error).toBe('API Error: 500');
    });
  });

  describe('getPaymentMethods', () => {
    it('returns withdrawal payment methods successfully', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: [
            {
              code: 'LEMON_CASH',
              name: 'Lemon Cash',
              requiresLemontag: true,
              requiresNetwork: false,
              requiresWalletAddress: false,
            },
          ],
        }),
      });

      const result = await getPaymentMethods('withdrawal');
      expect(result.data).toHaveLength(1);
      expect(result.data[0].code).toBe('LEMON_CASH');
      expect(result.error).toBeNull();
      expect(mockFetch.mock.calls[0][0]).toContain('/payment_methods?flow=withdrawal');
    });

    it('returns error when response is not ok', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ error: 'Invalid flow' }),
      });

      const result = await getPaymentMethods('invalid');
      expect(result.data).toBeNull();
      expect(result.error).toContain('Invalid flow');
    });
  });

  describe('getWithdrawalFeePreview', () => {
    it('returns fee preview successfully', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            withdrawalAmount: 1000,
            feeAmount: 60,
            feePercentage: 30,
            pendingProfit: 200,
            hasFee: true,
          },
        }),
      });

      const result = await getWithdrawalFeePreview('test@example.com', 1000);
      expect(result.data.feeAmount).toBe(60);
      expect(result.data.pendingProfit).toBe(200);
      expect(result.error).toBeNull();
    });

    it('sends the pending request being corrected, so its amount is not held back', async () => {
      mockFetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: {} }) });

      await getWithdrawalFeePreview('test@example.com', 1000, { replacesRequestId: 'abc-123' });

      expect(mockFetch.mock.calls.at(-1)[0]).toContain('amount=1000&replacesRequestId=abc-123');
    });

    it('returns error when API returns error', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ error: 'Monto inválido' }),
      });

      const result = await getWithdrawalFeePreview('test@example.com', -1);
      expect(result.data).toBeNull();
      expect(result.error).toBe('Monto inválido');
    });
  });

  describe('loginWithEmailPassword', () => {
    it('returns investor on success', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ investor: { email: 'test@example.com' } }),
      });

      const result = await loginWithEmailPassword('test@example.com', 'pass123');
      expect(result.data.email).toBe('test@example.com');
      expect(result.error).toBeNull();
    });

    it('returns error when credentials invalid', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: 'Credenciales inválidas' }),
      });

      const result = await loginWithEmailPassword('test@example.com', 'wrong');
      expect(result.data).toBeNull();
      expect(result.error).toBeDefined();
    });
  });

  describe('downloadInvestorMonthlyReport', () => {
    it('returns pdf blob and filename from content-disposition', async () => {
      const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: {
          get: (name) =>
            name.toLowerCase() === 'content-disposition'
              ? 'attachment; filename="Reporte julio - LUIS.pdf"'
              : null,
        },
        blob: async () => new Blob([pdfBytes], { type: 'application/pdf' }),
      });

      const result = await downloadInvestorMonthlyReport('luismc90@gmail.com');
      expect(result.error).toBeNull();
      expect(result.data.filename).toBe('Reporte julio - LUIS.pdf');
      expect(result.data.blob).toBeInstanceOf(Blob);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/investor/luismc90%40gmail.com/monthly_report'),
        expect.any(Object),
      );
    });

    it('returns REPORT_NOT_FOUND on 404', async () => {
      mockFetch.mockResolvedValueOnce({ ok: false, status: 404 });
      const result = await downloadInvestorMonthlyReport('luismc90@gmail.com', '2026-08');
      expect(result.data).toBeNull();
      expect(result.error).toBe('REPORT_NOT_FOUND');
    });
  });

  describe('API_BASE_URL', () => {
    it('should use environment variable if available', () => {
      expect(getInvestorData).toBeDefined();
      expect(getInvestorHistory).toBeDefined();
      expect(getWallets).toBeDefined();
      expect(getDepositOptions).toBeDefined();
      expect(getPaymentMethods).toBeDefined();
      expect(getWithdrawalFeePreview).toBeDefined();
      expect(createInvestorRequest).toBeDefined();
      expect(validateInvestor).toBeDefined();
      expect(downloadInvestorMonthlyReport).toBeDefined();
    });
  });

  describe('changeInvestorPassword', () => {
    it('returns success when password is changed', async () => {
      mockFetch.mockResolvedValueOnce({ ok: true, status: 200 });

      const result = await changeInvestorPassword('user@example.com', 'old123', 'new123');

      expect(result.success).toBe(true);
      expect(result.error).toBeNull();
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/auth/change_password'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            email: 'user@example.com',
            current_password: 'old123',
            new_password: 'new123',
          }),
        }),
      );
    });

    it('returns error when API returns non-ok', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: 'Contraseña actual incorrecta' }),
      });

      const result = await changeInvestorPassword('user@example.com', 'wrong', 'new123');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contraseña actual incorrecta');
    });

    it('returns error on network failure', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'));

      const result = await changeInvestorPassword('user@example.com', 'old123', 'new123');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Network error');
    });

    it('returns error with status when response not ok and json fails', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 502,
        json: async () => {
          throw new Error('Invalid JSON');
        },
      });

      const result = await changeInvestorPassword('user@example.com', 'old123', 'new123');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Error: 502');
    });
  });
});
