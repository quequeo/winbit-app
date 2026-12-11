import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { msUntilNextOperatingPublish } from '../utils/operatingTrade';

/** Margen después de las 19:00 h por si el reloj del dispositivo adelanta. */
export const OPERATING_PUBLISH_REFRESH_DELAY_MS = 60 * 1000;

/**
 * A las 19:00 h (Argentina) el backend publica la operativa del día: capital,
 * rendimientos e historial. Si la app está abierta en ese momento, vuelve a
 * pedir esos datos para que el inversor los vea sin recargar.
 */
export const useOperatingPublishRefresh = () => {
  const queryClient = useQueryClient();

  useEffect(() => {
    let timer;

    const schedule = () => {
      timer = setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['investor'] });
        queryClient.invalidateQueries({ queryKey: ['strategy-operations'] });
        schedule();
      }, msUntilNextOperatingPublish() + OPERATING_PUBLISH_REFRESH_DELAY_MS);
    };

    schedule();
    return () => clearTimeout(timer);
  }, [queryClient]);
};
