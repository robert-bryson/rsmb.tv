import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'node',
        include: ['scripts/__tests__/skiMap{Fixtures,Load,LoadWorker}.test.ts'],
        coverage: {
            enabled: true,
            provider: 'v8',
            include: [
                'scripts/ski-map-fixtures.ts',
                'scripts/ski-map-load.ts',
                'scripts/ski-map-load-worker.ts',
            ],
            reportsDirectory: 'coverage/ski-map-benchmarks',
            reporter: [['text', { skipFull: false }], 'json-summary'],
            thresholds: { perFile: true, branches: 80 },
        },
    },
});
