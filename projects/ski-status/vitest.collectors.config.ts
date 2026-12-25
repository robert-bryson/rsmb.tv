import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'node',
        include: [
            'scripts/__tests__/*Conditions.test.ts',
            'scripts/__tests__/ski*Reports.test.ts',
            'scripts/__tests__/skiCollector*.test.ts',
            'scripts/__tests__/skiOperator*.test.ts',
            'scripts/__tests__/ski{CatalogCoverage,Coverage,SourceInventory,Trial}.test.ts',
            'scripts/__tests__/syncSkiStatus.test.ts',
        ],
        coverage: {
            enabled: true,
            provider: 'v8',
            include: [
                'projects/ski-status/scripts/conditions-report-sources.ts',
                'projects/ski-status/scripts/operator-snow-source.ts',
                'projects/ski-status/scripts/source-inventory.ts',
            ],
            reportsDirectory: 'coverage/ski-collectors',
            reporter: [['text', { skipFull: false }], 'json-summary'],
            thresholds: { perFile: true, statements: 80, branches: 80, functions: 80, lines: 80 },
        },
    },
});
