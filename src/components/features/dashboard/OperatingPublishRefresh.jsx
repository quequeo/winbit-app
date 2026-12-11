import { useOperatingPublishRefresh } from '../../../hooks/useOperatingPublishRefresh';

/** Vuelve a pedir los datos del inversor a las 19:00 h (ver el hook). */
export const OperatingPublishRefresh = () => {
  useOperatingPublishRefresh();
  return null;
};
