// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseSnotelReport, snotelAreas } from '../../projects/ski-status/scripts/snotel-source';
import { skiDayStatus } from '../../src/features/ski-status/conditions';

const heavenly = snotelAreas[1];
const retrievedAt = '2026-07-06T19:10:00.000Z';
const series = {
    stationElement: { elementCode: 'SNWD', durationName: 'HOURLY', ordinal: 1, storedUnitCode: 'in', derivedData: false },
    values: [
        { date: '2026-07-06 12:00', value: 7 },
        { date: '2026-07-06 11:00', value: 0 },
        { date: '2026-07-06 09:00', value: 4 },
        { date: '2026-07-06 10:00', value: null },
    ],
};
const payload = [{ stationTriplet: heavenly.station, data: [series] }];

describe('USDA NRCS SNOTEL snow depth', () => {
    it('keeps a measured zero at the station and uses fixed Pacific Standard Time in summer', () => {
        const report = parseSnotelReport(payload, heavenly, retrievedAt);
        expect(report).toMatchObject({
            areaId: 'heavenly', status: 'unknown',
            source: { name: 'USDA NRCS SNOTEL', url: 'https://wcc.sc.egov.usda.gov/nwcc/site?sitenum=518' },
            reportedAt: '2026-07-06T19:00:00.000Z', snowReportedAt: '2026-07-06T19:00:00.000Z',
            snowByLocation: [{ location: 'Heavenly Valley SNOTEL station', baseCm: 0 }],
        });
        expect(report.baseCm).toBeUndefined();
        expect(report.snowfallCm).toBeUndefined();
        expect(report.lifts).toBeUndefined();
        expect(skiDayStatus(report, Date.parse(retrievedAt), 'America/Los_Angeles')).toBe('unknown');
    });

    it('converts inches to centimeters and skips negative, missing, and invalid observations', () => {
        const data = [{ ...series, values: [
            { date: '2026-07-06 09:00', value: 14 },
            { date: '2026-07-06 10:00', value: -99 },
            { date: '2026-07-06 11:00' },
            { date: '2026-06-31 11:00', value: 12 },
        ] }];
        const report = parseSnotelReport([{ ...payload[0], data }], heavenly, retrievedAt);
        expect(report.snowByLocation?.[0].baseCm).toBe(35.56);
        expect(report.snowReportedAt).toBe('2026-07-06T17:00:00.000Z');
    });

    it('rejects the wrong station, wrong unit, duplicate readings, and an empty series', () => {
        expect(() => parseSnotelReport(payload, snotelAreas[0], retrievedAt)).toThrow('Unexpected SNOTEL station');
        const metric = [{ ...payload[0], data: [{ ...series, stationElement: { ...series.stationElement, storedUnitCode: 'cm' } }] }];
        expect(() => parseSnotelReport(metric, heavenly, retrievedAt)).toThrow();
        const duplicate = [{ ...payload[0], data: [{ ...series, values: [series.values[1], series.values[1]] }] }];
        expect(() => parseSnotelReport(duplicate, heavenly, retrievedAt)).toThrow('Duplicate SNOTEL reading');
        const empty = [{ ...payload[0], data: [{ ...series, values: [] }] }];
        expect(() => parseSnotelReport(empty, heavenly, retrievedAt)).toThrow('No eligible SNOTEL snow depth');
    });
});
