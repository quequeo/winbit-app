import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getWithdrawalsStatus } from '../services/api';

const QUERY_KEY = ['withdrawalsStatus'];

/**
 * Si los retiros están pausados por el interruptor de emergencia del admin.
 * Si la consulta falla se asume que no: el servidor igual rechaza el retiro y
 * `markPaused` muestra el aviso en ese momento.
 */
export const useWithdrawalsStatus = () => {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const result = await getWithdrawalsStatus();
      if (result.error) throw new Error(result.error);
      return result.data;
    },
    staleTime: 1000 * 60,
    refetchOnWindowFocus: true,
    retry: false,
  });

  const markPaused = useCallback(() => {
    queryClient.setQueryData(QUERY_KEY, (prev) => ({ ...(prev || {}), paused: true }));
  }, [queryClient]);

  return { paused: data?.paused === true, markPaused };
};
