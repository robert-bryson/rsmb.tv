import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { normalizeSearch } from '../../utils/search';
import type { SkiArea } from './catalog';
import { skiLocationActions, skiLocationGroups, skiLocationLabels, skiLocationModes } from './skiFilters';
import { skiLocationCounts, type SkiLocationFilters } from './skiGeography';
import { SkiIcon, SkiIconButton } from './SkiIcon';

type Mode = keyof SkiLocationFilters;
export type ChangeLocationFilter = (mode: Mode, place: string) => void;

const locationGroups = skiLocationGroups.map(group => ({
    ...group,
    options: group.options.map(place => ({ ...place, name: normalizeSearch(place.label) })),
}));
const locationCodes = new Set(locationGroups.flatMap(group => group.options.map(place => place.code)));

function searchLocations(search: string) {
    const code = search.toUpperCase();
    const byCode = locationCodes.has(code);
    return locationGroups.map(group => ({
        ...group,
        options: group.options.filter(place => byCode ? place.code === code : place.name.includes(search)),
    })).filter(group => group.options.length > 0);
}

interface LocationProps {
    areas: readonly SkiArea[];
    locations: SkiLocationFilters;
    onChange: ChangeLocationFilter;
}

export function SkiLocationFilter({ areas, locations, onChange }: LocationProps) {
    const [mode, setMode] = useState<Mode>('include');
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState('country');
    const [current, setCurrent] = useState<string>();
    const search = useRef<HTMLInputElement>(null);
    const list = useRef<HTMLDivElement>(null);
    const counts = useMemo(() => skiLocationCounts(areas), [areas]);
    const term = normalizeSearch(query);
    const groups = term ? searchLocations(term) : locationGroups.filter(group => group.key === category);
    const places = groups.flatMap(group => group.options);
    const active = places.find(place => place.value === current) ?? places[0];
    const selected = skiLocationModes.flatMap(action => locations[action].map(value => ({ action, value })));

    function changeSearch(value: string) {
        setQuery(value);
        setCurrent(undefined);
        if (list.current) list.current.scrollTop = 0;
    }

    function clearSearch() {
        changeSearch('');
        search.current?.focus();
    }

    // Keep the entire list one Tab stop, including when a search hides the focused place.
    function navigate(event: KeyboardEvent<HTMLDivElement>) {
        if (!active) return;
        const index = places.indexOf(active);
        let next: number;
        switch (event.key) {
            case 'ArrowDown': next = Math.min(index + 1, places.length - 1); break;
            case 'ArrowUp': next = Math.max(index - 1, 0); break;
            case 'Home': next = 0; break;
            case 'End': next = places.length - 1; break;
            case ' ':
            case 'Enter':
                event.preventDefault();
                onChange(mode, active.value);
                return;
            default: return;
        }
        event.preventDefault();
        list.current?.querySelectorAll<HTMLElement>('[role="option"]')[next]?.focus();
    }

    return <section className="ski-location-fields" aria-labelledby="ski-location-title">
        <div className="ski-location-heading">
            <h3 id="ski-location-title"><SkiIcon name="pin" />Location</h3>
            <div className="ski-location-mode" role="group" aria-label="Location action">
                {skiLocationModes.map(action => <button key={action} type="button" data-mode={action}
                    aria-pressed={mode === action} onClick={() => setMode(action)}>
                    <SkiIcon name={action === 'include' ? 'plus' : 'minus'} />{skiLocationActions[action]}
                </button>)}
            </div>
        </div>
        <div className="ski-location-search">
            <SkiIcon name="search" />
            <input type="search" ref={search} value={query} aria-label="Search locations" className="ski-input"
                placeholder="Search by name or code" autoComplete="off" aria-controls="ski-place-list"
                onChange={event => changeSearch(event.target.value)}
                onKeyDown={event => {
                    if (event.key === 'Escape' && query) {
                        event.preventDefault();
                        clearSearch();
                    } else if (event.key === 'ArrowDown' && active) {
                        event.preventDefault();
                        list.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
                    } else if (event.key === 'Enter' && places.length === 1 && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        onChange(mode, active.value);
                    }
                }} />
            {query && <SkiIconButton icon="close" className="ski-quiet-button" label="Clear location search" onClick={clearSearch} />}
        </div>
        {selected.length > 0 && <div className="ski-location-chips" role="group" aria-label="Selected locations">
            {selected.map(({ action, value }) => <button key={`${action}:${value}`} type="button" className="ski-chip" data-mode={action}
                aria-label={`Remove ${skiLocationActions[action]} ${skiLocationLabels.get(value)}`}
                onClick={() => { onChange(action, value); search.current?.focus(); }}>
                <SkiIcon name={action === 'include' ? 'plus' : 'minus'} /><span>{skiLocationLabels.get(value)}</span><SkiIcon name="close" />
            </button>)}
        </div>}
        <div className="ski-place-options">
            {!term && <div className="ski-place-categories" role="group" aria-label="Browse locations">
                {locationGroups.map(group => <button type="button" key={group.key} aria-pressed={category === group.key}
                    onClick={() => { setCategory(group.key); changeSearch(''); }}>
                    {group.label}
                </button>)}
            </div>}
            <div id="ski-place-list" ref={list} role="listbox" aria-multiselectable="true" aria-describedby="ski-location-help"
                aria-label={`Locations to ${mode}`} onKeyDown={navigate}>
                {groups.map(group => <div key={group.label} role="group" aria-label={group.label}>
                    {term && <div aria-hidden="true" className="ski-place-group"><span>{group.label}</span><span>Ski areas</span></div>}
                    {group.options.map(place => {
                        const action = locations.exclude.includes(place.value) ? 'exclude' : locations.include.includes(place.value) ? 'include' : undefined;
                        const count = counts.get(place.value) ?? 0;
                        return <div key={place.value} role="option" aria-selected={action === mode}
                            aria-description={action === 'include' ? 'Included' : action === 'exclude' ? 'Excluded' : undefined}
                            tabIndex={active === place ? 0 : -1} data-mode={action}
                            onFocus={() => setCurrent(place.value)} onClick={() => onChange(mode, place.value)}>
                            <span className="ski-place-mark">{action && <SkiIcon name={action === 'include' ? 'check' : 'minus'} />}</span>
                            <span><span>{place.label}</span>{place.code && <small> {place.code}</small>}</span>
                            <span className="ski-place-count">{count}<span className={term ? 'sr-only' : undefined}> {count === 1 ? 'area' : 'areas'}</span></span>
                        </div>;
                    })}
                </div>)}
            </div>
            {!places.length && <p role="status">No matching locations. Try a country, state or province.</p>}
        </div>
        <p className="ski-filter-hint" id="ski-location-help">
            {mode === 'include' ? 'Match any included location. Exclusions take priority.' : 'Exclusions take priority. This browser saves them for your next visit.'}
        </p>
    </section>;
}
