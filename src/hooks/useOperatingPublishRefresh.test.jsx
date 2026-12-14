import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  OPERATING_PUBLISH_REFRESH_DELAY_MS,
  useOperatingPublishRefresh,
} from './useOperatingPublishRefresh';

const MINUTE_MS = 60 * 1000;

const renderWithClient = () => {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue();
  const wrapper = ({ children }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const view = renderHook(() => useOperatingPublishRefresh(), { wrapper });
  return { invalidate, view };
};

describe('useOperatingPublishRefresh', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('refetches investor data and operations right after 19:00 Argentina', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T21:30:00.000Z')); // 18:30 AR
    const { invalidate } = renderWithClient();

    vi.advanceTimersByTime(30 * MINUTE_MS); // 19:00 AR
    expect(invalidate).not.toHaveBeenCalled();

    vi.advanceTimersByTime(OPERATING_PUBLISH_REFRESH_DELAY_MS);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['investor'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['strategy-operations'] });
  });

  it('schedules the next refresh for the following day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T21:30:00.000Z')); // 18:30 AR
    const { invalidate } = renderWithClient();

    vi.advanceTimersByTime(30 * MINUTE_MS + OPERATING_PUBLISH_REFRESH_DELAY_MS);
    invalidate.mockClear();

    vi.advanceTimersByTime(23 * 60 * MINUTE_MS);
    expect(invalidate).not.toHaveBeenCalled();

    vi.advanceTimersByTime(60 * MINUTE_MS);
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it('stops the timer on unmount', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T21:30:00.000Z'));
    const { invalidate, view } = renderWithClient();

    view.unmount();
    vi.advanceTimersByTime(24 * 60 * MINUTE_MS);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
