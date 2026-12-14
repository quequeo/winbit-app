import { describe, it, expect } from 'vitest';
import { computeWithdrawableBalance } from './computeWithdrawableBalance';

describe('computeWithdrawableBalance', () => {
  it('returns full balance when no pending items', () => {
    expect(
      computeWithdrawableBalance({
        portfolioBalance: 1000,
        history: [],
      }),
    ).toEqual({
      portfolioBalance: 1000,
      pendingWithdrawals: 0,
      approvedWithdrawals: 0,
      pendingFees: 0,
      pendingAdjustments: 0,
      unpublished: 0,
      availableForWithdrawal: 1000,
    });
  });

  it('uses the backend amount: published capital on a positive day', () => {
    // Publicado 10.100 (ayer 19 h), real 10.302, retiro pendiente de 600.
    const result = computeWithdrawableBalance({
      portfolioBalance: 10_100,
      history: [{ movement: 'WITHDRAWAL', status: 'PENDING', amount: 600 }],
      serverAvailable: 9_500,
    });
    expect(result.availableForWithdrawal).toBe(9_500);
    expect(result.pendingWithdrawals).toBe(600);
    expect(result.unpublished).toBe(0);
  });

  it('uses the backend amount: real capital on a negative day', () => {
    // Publicado 10.100, real 9.898: la diferencia se muestra como movimientos de hoy.
    const result = computeWithdrawableBalance({
      portfolioBalance: 10_100,
      history: [],
      serverAvailable: 9_898,
    });
    expect(result.availableForWithdrawal).toBe(9_898);
    expect(result.unpublished).toBe(202);
  });

  it('holds back withdrawals approved today that show in the capital at 19:00', () => {
    const result = computeWithdrawableBalance({
      portfolioBalance: 10_100,
      history: [
        { id: 'request_9', movement: 'WITHDRAWAL', status: 'APPROVED', amount: 1_000 },
        { movement: 'WITHDRAWAL', status: 'PENDING', amount: 600 },
      ],
      serverAvailable: 8_500,
    });
    expect(result.approvedWithdrawals).toBe(1_000);
    expect(result.unpublished).toBe(0);
    expect(result.availableForWithdrawal).toBe(8_500);
  });

  it('without the backend amount, also holds back approved withdrawals', () => {
    const result = computeWithdrawableBalance({
      portfolioBalance: 1000,
      history: [{ movement: 'WITHDRAWAL', status: 'APPROVED', amount: 300 }],
    });
    expect(result.availableForWithdrawal).toBe(700);
  });

  it('subtracts pending withdrawals', () => {
    const result = computeWithdrawableBalance({
      portfolioBalance: 1000,
      history: [
        { movement: 'WITHDRAWAL', status: 'PENDING', amount: 200 },
        { movement: 'WITHDRAWAL', status: 'COMPLETED', amount: 50 },
      ],
    });
    expect(result.pendingWithdrawals).toBe(200);
    expect(result.availableForWithdrawal).toBe(800);
  });

  it('does not hold back cancelled withdrawals', () => {
    const result = computeWithdrawableBalance({
      portfolioBalance: 1000,
      history: [
        { id: 'request_1', movement: 'WITHDRAWAL', status: 'CANCELLED', amount: 300 },
        { id: 'request_2', movement: 'WITHDRAWAL', status: 'PENDING', amount: 100 },
      ],
    });
    expect(result.pendingWithdrawals).toBe(100);
    expect(result.availableForWithdrawal).toBe(900);
  });

  it('never returns negative available balance', () => {
    const result = computeWithdrawableBalance({
      portfolioBalance: 100,
      history: [{ movement: 'WITHDRAWAL', status: 'PENDING', amount: 500 }],
      pendingFees: 50,
    });
    expect(result.availableForWithdrawal).toBe(0);
  });
});
