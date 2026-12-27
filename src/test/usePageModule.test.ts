import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { usePageModule } from '../hooks/usePageModule';
import { moduleLoader } from '../navigation/moduleLoader';

type Props = { load?: () => Promise<string> };

it('renders the prepared map on the first commit and hides it when the route changes', async () => {
    const load = moduleLoader(async () => 'renderer');
    await load();
    const { result, rerender } = renderHook(({ active }) => usePageModule(active ? load : undefined),
        { initialProps: { active: true } });
    expect(result.current).toBe('renderer');
    rerender({ active: false });
    expect(result.current).toBeUndefined();
    rerender({ active: true });
    expect(result.current).toBe('renderer');
});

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
