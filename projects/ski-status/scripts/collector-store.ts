import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { collectorState, type CollectorState } from './collection-schedule.ts';
import { manifestName, type ConditionsStore, type StoredObject } from './conditions-store.ts';

const maxState = 16 * 1024 * 1024;
const stateFile = 'state.json.gz';
export type Journal = {
    load(): Promise<CollectorState>;
    save(state: CollectorState): Promise<void>;
    record(file: string, data: unknown): Promise<void>;
};

function decode(body: Buffer) {
    return collectorState.parse(JSON.parse(gunzipSync(body, { maxOutputLength: maxState }).toString()));
}

function encode(data: unknown) {
    const bytes = Buffer.from(JSON.stringify(data));
    if (bytes.length > maxState) throw Error('Collector record exceeds size limit');
    return gzipSync(bytes, { level: 3 });
}

// The directory lock in withConditionsStore covers this journal as well.
export function localJournal(root: string): Journal {
    async function record(file: string, data: unknown) {
        const path = join(root, file);
        const staging = `${path}.${randomUUID()}.tmp`;
        await mkdir(dirname(path), { recursive: true, mode: 0o700 });
        await writeFile(staging, encode(data), { flag: 'wx', mode: 0o600 });
        await rename(staging, path);
    }
    return {
        async load() {
            try {
                return decode(await readFile(join(root, stateFile)));
            } catch (error) {
                if ((error as NodeJS.ErrnoException).code === 'ENOENT') return collectorState.parse({});
                throw error;
            }
        },
        save: state => record(stateFile, state),
        record,
    };
}

function s3Objects(client: S3Client, Bucket: string, prefix: string) {
    return {
        async get(file: string, limit: number): Promise<StoredObject | undefined> {
            const Key = prefix + file;
            try {
                const result = await client.send(new GetObjectCommand({ Bucket, Key, Range: `bytes=0-${limit}` }));
                if (!result.Body || !result.ETag) throw Error('Missing S3 object body or validator');
                const body = Buffer.from(await result.Body.transformToByteArray());
                if (body.length > limit) throw Error('S3 object exceeds size limit');
                return { body, etag: result.ETag };
            } catch (error) {
                if (!(error instanceof Error) || !['NoSuchKey', 'AccessDenied'].includes(error.name)) throw error;
                // With prefix-scoped ListBucket access S3 can return 403 for an absent key.
                const list = await client.send(new ListObjectsV2Command({ Bucket, Prefix: Key, MaxKeys: 1 }));
                if (list.Contents?.some(item => item.Key === Key)) throw error;
            }
        },
        async put(file: string, Body: Buffer, CacheControl: string, condition?: { IfMatch: string } | { IfNoneMatch: '*' }) {
            const result = await client.send(new PutObjectCommand({
                Bucket, Key: prefix + file, Body, CacheControl, ContentType: file.endsWith('.gz') ? 'application/gzip' : 'application/json',
                ...condition,
            }));
            return result.ETag;
        },
    };
}

export function s3Journal(client: S3Client, bucket: string, scope: 'hosted' | 'trial' = 'hosted'): Journal {
    if (!bucket || bucket === 'rsmbtv-temperature-data') throw Error('Use a private bucket for the collector journal');
    const objects = s3Objects(client, bucket, 'collector/' + scope + '/');
    let etag: string | undefined;
    const privateCache = 'private, no-store';
    return {
        async load() {
            const object = await objects.get(stateFile, maxState);
            etag = object?.etag;
            return object ? decode(object.body) : collectorState.parse({});
        },
        async save(state) {
            etag = await objects.put(stateFile, encode(state), privateCache, etag ? { IfMatch: etag } : { IfNoneMatch: '*' });
            if (!etag) throw Error('Missing collector state ETag');
        },
        async record(file, data) {
            await objects.put(file, encode(data), privateCache);
        },
    };
}

export function s3ConditionsStore(client: S3Client, bucket: string, hosted: boolean): ConditionsStore {
    const objects = s3Objects(client, bucket, hosted ? 'ski-status/' : 'trial/');
    const cache = (seconds: number) => hosted ? `public, max-age=${seconds}` : 'private, no-store';
    return {
        read: objects.get,
        async write(file, body) { await objects.put(file, body, cache(86400)); },
        async commit(body, previous) {
            if (previous && !previous.etag) throw Error('Missing manifest ETag');
            await objects.put(manifestName, body, cache(60), previous?.etag ? { IfMatch: previous.etag } : { IfNoneMatch: '*' });
        },
    };
}
