import { useEffect, useRef, useState, type RefObject } from 'react';
import type { useSkiSearch } from './useSkiSearch';
import type { SkiMatch } from './featureSearch';
import { formatSkiLocation } from './skiGeography';
import { SkiIcon, SkiIconButton } from './SkiIcon';

const page = 30;

export function SkiSearch({ input, query, search, onChange, onChoose, onCommit, onClear }: {
    input: RefObject<HTMLInputElement | null>;
    query: string;
    search: ReturnType<typeof useSkiSearch>;
    onChange: (value: string) => void;
    onChoose: (hit: SkiMatch) => void;
    onCommit: () => void;
    onClear: () => void;
}) {
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(-1);
    const [limit, setLimit] = useState(page);
    const list = useRef<HTMLDivElement>(null);
    const { results, hasAreas, loading, offline } = search;
    const visible = open && results.length > 0;
    const current = visible && results[active] ? active : -1;
    useEffect(() => {
        if (current >= 0) list.current?.children[current]?.scrollIntoView({ block: 'nearest' });
    }, [current]);
    function reset(show: boolean) {
        setOpen(show);
        setActive(-1);
        setLimit(page);
        if (list.current) list.current.scrollTop = 0;
    }
    function choose(hit: SkiMatch) {
        reset(false);
        onChoose(hit);
    }
    return <div className="ski-search">
        <label htmlFor="ski-area-search" className="sr-only">Search areas</label>
        <SkiIcon name="search" />
        <input ref={input} className="ski-input" type="search" id="ski-area-search" value={query}
            autoComplete="off" aria-description="Find resorts, lifts, trails, cafés, parking and other features. Use the arrow keys to select a result."
            aria-autocomplete="list" aria-controls={visible ? 'ski-suggestions' : undefined}
            aria-activedescendant={current < 0 ? undefined : 'ski-option-' + current}
            onFocus={() => { search.requestIndex(); reset(true); }}
            onClick={() => setOpen(true)}
            onChange={event => { reset(true); onChange(event.target.value); }}
            onBlur={() => { reset(false); onCommit(); }}
            onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Escape' && open && query) {
                    event.stopPropagation();
                    event.preventDefault();
                    reset(false);
                } else if (results.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                    event.preventDefault();
                    setOpen(true);
                    const next = event.key === 'ArrowDown' ? Math.min(results.length - 1, current + 1) : Math.max(0, current - 1);
                    setLimit(count => Math.max(count, next + 1));
                    setActive(next);
                } else if (event.key === 'Enter') {
                    event.preventDefault();
                    if (current >= 0) choose(results[current]);
                    else if (visible && !hasAreas) choose(results[0]);
                    // A late directory response must not reopen the list over the controls.
                    else { reset(false); onCommit(); }
                }
            }} placeholder="Search areas & features" />
        {query && <SkiIconButton className="ski-search-clear ski-quiet-button" icon="close" label="Clear search"
            onClick={() => { input.current?.focus({ preventScroll: true }); reset(false); onClear(); }} />}
        {open && (visible || loading || offline) && <div className="ski-suggestions">
            <div role="status">{loading ? 'Searching features…' : offline ? 'Feature search unavailable. Area filters still work.' :
                results.length.toLocaleString() + (results.length === 1 ? ' match' : ' matches') + ' across all ski areas'}</div>
            {visible && <div role="listbox" aria-label="Ski areas and features" id="ski-suggestions" ref={list}
                onScroll={({ currentTarget: el }) => {
                    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 100) setLimit(count => Math.min(count + page, results.length));
                }} onMouseDown={event => event.preventDefault()}>
                {results.slice(0, limit).map((hit, i) => {
                    const { area, feature } = hit;
                    const location = feature?.[2];
                    return <div role="option" id={'ski-option-' + i} key={i} aria-selected={i === current}
                        aria-setsize={results.length} aria-posinset={i + 1} onClick={() => choose(hit)}>
                        <span>{feature?.[1] ?? area.name}</span>
                        <span>{feature?.[0] ?? 'Ski area'}</span>
                        <small>{feature ? [area.name, location?.sector, location?.host, location?.listed ? 'No mapped position' :
                            location?.approximate ? 'Approximate' : ''].filter(Boolean).join(' · ') : formatSkiLocation(area)}</small>
                    </div>;
                })}
            </div>}
        </div>}
    </div>;
}
