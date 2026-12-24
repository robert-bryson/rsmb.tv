import { S3Client } from '@aws-sdk/client-s3';
import { collectTick } from './collection-run.ts';
import { s3ConditionsStore, s3Journal } from './collector-store.ts';
import { sha256 } from '../../../src/features/ski-status/schemas.ts';

declare const __SKI_CATALOG_REVISION__: string;
const client = new S3Client({ maxAttempts: 2 });

export async function handler(event: { scheduledAt: string }, context: { getRemainingTimeInMillis(): number }) {
    const bucket = process.env.SKI_PRIVATE_BUCKET;
    const hosted = process.env.SKI_PUBLIC_BUCKET;
    if (!bucket || hosted === bucket || bucket === 'rsmbtv-temperature-data') throw Error('Invalid ski collector buckets');
    const scheduledAt = Date.parse(event.scheduledAt);
    const catalogRevision = sha256.parse(__SKI_CATALOG_REVISION__);
    const result = await collectTick(s3ConditionsStore(client, hosted || bucket, !!hosted), s3Journal(client, bucket, hosted ? 'hosted' : 'trial'), {
        // Trial changes the destination only. Exercise the same sources and activation gate.
        scope: 'hosted', scheduledAt, catalogRevision, deadline: Date.now() + context.getRemainingTimeInMillis() - 25_000,
        // Detailed failure reasons are captured in the private journal.
        warn: () => {},
    });
    if (!result) return { skipped: true };
    const { stats, coverage } = result;
    console.log(JSON.stringify({
        _aws: { Timestamp: Date.now(), CloudWatchMetrics: [{
            Namespace: 'SkiStatus', Dimensions: [['Scope']],
            Metrics: [{ Name: 'Heartbeat' }, { Name: 'CurrentReports' }, { Name: 'ProviderFailures' }],
        }] },
        Scope: hosted ? 'hosted' : 'trial', Heartbeat: 1, CurrentReports: coverage.recentReports,
        ProviderFailures: stats.failed, requests: stats.requests, units: stats.units, bytes: stats.bytes,
    }));
    return { updatedAt: result.pending ? undefined : result.manifest.updatedAt, pending: result.pending, ...stats };
}
