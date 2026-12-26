import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { usePageModule } from '../hooks/usePageModule';

type Props = { load?: () => Promise<string> };

it('only starts the requested import and hides its result when the route changes', async () => {
    const load = vi.fn(async () => 'ski page');
    const { result, rerender } = renderHook(({ load }: Props) => usePageModule(load), { initialProps: {} });
    expect(result.current).toBeUndefined();
    await act(async () => { rerender({ load }); });
    expect(result.current).toBe('ski page');
    rerender({ load });
    expect(load).toHaveBeenCalledTimes(1);
    rerender({});
    expect(result.current).toBeUndefined();
});

it('ignores a failed download from the previous route', async () => {
    let fail!: (reason: Error) => void;
    const previous = new Promise<string>((_, reject) => { fail = reject; });
    const { result, rerender } = renderHook(({ load }: Props) => usePageModule(load), {
        initialProps: { load: () => previous },
    });
    await act(async () => { rerender({ load: async () => 'new page' }); });
    expect(result.current).toBe('new page');
    await act(async () => { fail(new Error('old page offline')); });
    expect(result.current).toBe('new page');
});
