import { useEffect, useMemo, useRef, useState } from 'react';
import seedReports from '../../../projects/ski-status/data/conditions/pilot-reports.json';
import seedForecasts from '../../../projects/ski-status/data/conditions/pilot-forecasts.json';
import operatorReports from '../../../projects/ski-status/data/conditions/operator-reports.json';
import { catalogReport, forecastSnapshotSchema, mergeResortReports, reportSnapshotSchema } from './conditions';
import { loadConditionsFeed, type ConditionsFeed } from './conditions-feed';

const minute = 60_000;
const initialReports = reportSnapshotSchema.parse(seedReports);
const initialForecasts = forecastSnapshotSchema.parse(seedForecasts);
const reviewedReports = reportSnapshotSchema.parse(operatorReports).reports.map(catalogReport);

export function useSkiConditions(details = false) {
    const previous = useRef<ConditionsFeed>({});
    const [now, setNow] = useState(Date.now);
    const [feed, setFeed] = useState<ConditionsFeed>({});
    const [feedStatus, setFeedStatus] = useState<'checking' | 'available' | 'unavailable'>('checking');

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        let refresh: ReturnType<typeof setTimeout>;
        let loading = false;
        async function load() {
            if (signal.aborted || document.hidden || loading) return;
            loading = true;
            setFeedStatus(status => status === 'unavailable' ? 'checking' : status);
            try {
                const next = await loadConditionsFeed(previous.current, signal, !details);
                if (signal.aborted) return;
                setFeedStatus(details && next.reports?.overview ? 'unavailable' : 'available');
                if (next !== previous.current) {
                    previous.current = next;
                    setFeed(next);
                    setNow(Date.now());
                }
            } catch {
                // Keep the most recent valid snapshots on provider and network failures.
                if (!signal.aborted) setFeedStatus('unavailable');
            } finally {
                loading = false;
                if (!signal.aborted && !document.hidden) refresh = setTimeout(load, minute);
            }
        }
        void load();
        const tick = () => { if (!document.hidden) setNow(Date.now()); };
        const visibility = () => {
            clearTimeout(refresh);
            tick();
            if (!document.hidden) void load();
        };
        const clock = window.setInterval(tick, minute);
        document.addEventListener('visibilitychange', visibility);
        return () => {
            controller.abort();
            clearTimeout(refresh);
            window.clearInterval(clock);
            document.removeEventListener('visibilitychange', visibility);
        };
    }, [details]);

    const reportData = feed.reports?.data ?? initialReports;
    const forecastData = feed.forecasts?.data ?? initialForecasts;
    const reports = useMemo(() => {
        const latest = new Map(reviewedReports.map(report => [report.areaId, report]));
        for (const report of reportData.reports) {
            const previous = latest.get(report.areaId);
            latest.set(report.areaId, catalogReport(previous ? mergeResortReports(previous, report, now) : report));
        }
        return latest;
    }, [reportData, now]);
    const forecasts = useMemo(() => new Map(forecastData.forecasts.map(forecast => [forecast.areaId, forecast])), [forecastData]);
    const summitForecasts = useMemo(() => new Map(forecastData.summits?.map(forecast => [forecast.areaId, forecast])), [forecastData]);
    return useMemo(() => ({
        reports, forecasts, summitForecasts, now, feed, feedStatus, reportsLoading: feedStatus === 'checking',
        reportsGeneratedAt: reportData.generatedAt, forecastsGeneratedAt: forecastData.generatedAt,
    }), [reports, forecasts, summitForecasts, now, feed, feedStatus, reportData.generatedAt, forecastData.generatedAt]);
}

export type SkiConditions = ReturnType<typeof useSkiConditions>;
