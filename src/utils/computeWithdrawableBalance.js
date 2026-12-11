import { sumAmountByStatus, sumPendingAmount } from './transactionHelpers';

/**
 * Capital disponible para retiro = portafolio − retiros pendientes − comisiones pendientes (si aplica).
 *
 * Si el backend manda `serverAvailable` (availableToWithdrawUSD), manda ese: es el menor entre el
 * capital publicado a las 19:00 h y el real, menos retiros aprobados que todavía no se reflejan y
 * pendientes (la misma regla con la que valida la solicitud). Lo que no explican los retiros
 * pendientes o aprobados se muestra como movimientos de hoy (por ejemplo, un día negativo).
 */
export const computeWithdrawableBalance = ({
  portfolioBalance = 0,
  history = [],
  pendingFees = 0,
  pendingAdjustments = 0,
  serverAvailable = null,
}) => {
  const balance = Number(portfolioBalance) || 0;
  const pendingWithdrawals = sumPendingAmount(history, 'WITHDRAWAL');
  const approvedWithdrawals = sumAmountByStatus(history, 'WITHDRAWAL', 'APPROVED');
  const fees = Number(pendingFees) || 0;
  const adjustments = Number(pendingAdjustments) || 0;
  const local = balance - pendingWithdrawals - approvedWithdrawals - fees - adjustments;

  const server = serverAvailable == null ? NaN : Number(serverAvailable);
  const hasServer = Number.isFinite(server);
  const available = hasServer ? server : local;
  const unpublished = hasServer ? Math.max(0, Math.round((local - server) * 100) / 100) : 0;

  return {
    portfolioBalance: balance,
    pendingWithdrawals,
    approvedWithdrawals,
    pendingFees: fees,
    pendingAdjustments: adjustments,
    unpublished,
    availableForWithdrawal: Math.max(0, available),
  };
};
