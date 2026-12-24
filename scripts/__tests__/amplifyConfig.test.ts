// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import ts from 'typescript';
import { parse } from 'yaml';
import { cameraFrameSources, cameraImageSources } from '../../shared/skiCameraSources';
import { cameraPolicy } from '../camera-policy';
import { alaskaImageRoot, cameraListOrigins, fintrafficImages, mobilitatImages, mdtImageRoot, michiganImages, michiganRwis, newMexicoImagePath, publicCameraRoots, roadMapImageRoots, wyomingImagePath } from '../../shared/skiDriving';
import { snowDepthTileEndpoint } from '../../src/features/ski-status/skiMapOverlays';
import { naipEndpoint, usgsTiles } from '../../src/features/ski-status/usgsImagery';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const npmInstallCommand = `npm install --global "$(node -p "require('./package.json').packageManager")"`;

function readRepoFile(relativePath: string) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf-8');
}

function getPhaseCommands(config: string, phaseName: string) {
    const parsed = parse(config) as {
        frontend: { phases: Record<string, { commands: string[] }> };
    };
    return parsed.frontend.phases[phaseName].commands;
}

describe('amplify.yml', () => {
    it('installs the checked-in Node version before installing dependencies', () => {
        const nodeVersion = readRepoFile('.nvmrc').trim();
        const preBuildCommands = getPhaseCommands(readRepoFile('amplify.yml'), 'preBuild');

        expect(nodeVersion).toMatch(/^24\.\d+\.\d+$/);
        expect(preBuildCommands).toEqual([
            'nvm install',
            'if [ "$AWS_BRANCH" = "main" ]; then node scripts/verify-preview-revision.js; fi',
            npmInstallCommand,
            'npm ci --cache .npm --prefer-offline',
        ]);
        expect(preBuildCommands).not.toContain('nvm use');
    });

    it('builds the committed Vite output directory and caches only npm artifacts', () => {
        const { frontend } = parse(readRepoFile('amplify.yml'));

        expect(frontend.artifacts).toEqual({ baseDirectory: 'dist', files: ['**/*'] });
        expect(frontend.cache.paths).toEqual(['.npm/**/*']);
    });

    it.each([
        ['dev', 'run build:dev'],
        ['main', 'run build'],
        ['feature/dev', 'run build'],
        ['', 'run build'],
    ])('runs the correct build for branch %j', (branch, expectedCommand) => {
        const commands = getPhaseCommands(readRepoFile('amplify.yml'), 'build');
        // Replace npm so the actual branch condition runs without imports or deployment.
        const script = ['npm() { printf \'%s\\n\' "$*"; }', ...commands].join('\n');
        const result = execFileSync('bash', ['-e', '-c', script], {
            env: { ...process.env, AWS_BRANCH: branch }, encoding: 'utf8',
        });
        expect(result.trim()).toBe(expectedCommand);
    });

    it('changes the deployment artifact when the same commit is rebuilt without publishing secrets', () => {
        const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'rsmb-deployment-'));
        try {
            fs.mkdirSync(path.join(cwd, 'dist'));
            const script = getPhaseCommands(readRepoFile('amplify.yml'), 'postBuild').join('\n');
            const markerPath = path.join(cwd, 'dist/deployment.json');
            const build = (jobId: string) => {
                execFileSync('bash', ['-e', '-c', script], {
                    cwd,
                    env: { ...process.env, AWS_COMMIT_ID: 'same-commit', AWS_JOB_ID: jobId, AWS_SECRET_ACCESS_KEY: 'must-stay-private' },
                });
                return fs.readFileSync(markerPath, 'utf8');
            };
            const first = build('0000000416');
            const second = build('0000000417');
            expect(second).not.toBe(first);
            expect(JSON.parse(first)).toEqual({ commitId: 'same-commit', jobId: '0000000416' });
            expect(JSON.parse(second)).toEqual({ commitId: 'same-commit', jobId: '0000000417' });
            expect(second).not.toContain('must-stay-private');
        } finally {
            fs.rmSync(cwd, { recursive: true, force: true });
        }
    });

    it.each(['AWS_COMMIT_ID', 'AWS_JOB_ID'])('rejects a deployment marker without %s', missing => {
        const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'rsmb-deployment-'));
        try {
            fs.mkdirSync(path.join(cwd, 'dist'));
            const script = getPhaseCommands(readRepoFile('amplify.yml'), 'postBuild').join('\n');
            const env = { ...process.env, AWS_COMMIT_ID: 'same-commit', AWS_JOB_ID: '0000000417', [missing]: '' };
            expect(() => execFileSync('bash', ['-e', '-c', script], { cwd, env, stdio: 'pipe' }))
                .toThrow(/Missing Amplify build identity/);
            expect(fs.existsSync(path.join(cwd, 'dist/deployment.json'))).toBe(false);
        } finally {
            fs.rmSync(cwd, { recursive: true, force: true });
        }
    });
});

describe('temperature sync workflow', () => {
    it.each([
        ['daily', false, 'args=--recent-only\nlabel=recent-only\n'],
        ['monthly', false, 'args=\nlabel=full\n'],
        ['manual', false, 'args=--recent-only\nlabel=recent-only\n'],
        ['manual', true, 'args=\nlabel=full\n'],
    ])('selects the %s sync mode (full_sync: %s)', (event, fullSync, expected) => {
        const workflow = parse(readRepoFile('.github/workflows/sync-temperatures.yml'));
        const schedule = event === 'manual' ? '' : workflow.on.schedule[event === 'daily' ? 0 : 1].cron;
        const mode = workflow.jobs.sync.steps.find((step: { id?: string }) => step.id === 'mode');
        const script = mode.run
            .replaceAll('${{ github.event_name }}', event === 'manual' ? 'workflow_dispatch' : 'schedule')
            .replaceAll('${{ github.event.schedule }}', schedule)
            .replaceAll('${{ inputs.full_sync }}', String(fullSync));
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rsmb-temperature-mode-'));
        const output = path.join(root, 'github-output');
        try {
            execFileSync('bash', ['-e', '-o', 'pipefail', '-c', script], {
                env: { ...process.env, GITHUB_OUTPUT: output }, stdio: 'pipe',
            });
            expect(fs.readFileSync(output, 'utf8')).toBe(expected);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
});

describe('tornado publication workflow', () => {
    function steps() {
        return (parse(readRepoFile('.github/workflows/sync-tornadoes.yml')) as {
            jobs: { sync: { steps: Array<{ name: string; run?: string; env?: Record<string, string> }> } };
        }).jobs.sync.steps;
    }

    it('validates generated data before upload and public data after cache invalidation', () => {
        const workflowSteps = steps();
        const orderedNames = [
            'Sync tornado data (all years, cached downloads)',
            'Verify generated tornado publication',
            'Upload tornado data to S3',
            'Invalidate CloudFront cache',
            'Verify public tornado publication',
        ];
        const positions = orderedNames.map(name => workflowSteps.findIndex(step => step.name === name));
        expect(Math.min(...positions)).toBeGreaterThanOrEqual(0);
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
        const local = workflowSteps[positions[1]];
        const remote = workflowSteps[positions[4]];
        expect(local.env?.VITE_TORNADO_DATA_BASE_URL).toBe('/data/tornadoes');
        expect(local.run).toBe('npm run verify-tornado-publication');
        expect(remote.env?.VITE_TORNADO_DATA_BASE_URL).toBeUndefined();
        expect(remote.run).toContain('npm run verify-tornado-publication');
    });

    it.each([0, 2, 6])('verifies the public CDN after %s failures and bounds retries', failures => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rsmb-tornado-publication-'));
        const log = path.join(root, 'calls.txt');
        const waits = path.join(root, 'waits.txt');
        const step = steps().find(step => step.name === 'Verify public tornado publication')!;
        const stub = [
            'npm() {',
            "  printf '%s\\n' \"$*\" >> \"$PUBLICATION_CALL_LOG\"",
            '  [ "$(wc -l < "$PUBLICATION_CALL_LOG")" -gt "$PUBLICATION_FAILURES" ]',
            '}',
            "sleep() { printf '%s\\n' \"$*\" >> \"$PUBLICATION_WAIT_LOG\"; }",
        ].join('\n');
        try {
            const run = () => execFileSync('bash', ['-e', '-o', 'pipefail', '-c', stub + '\n' + step.run], {
                env: { ...process.env, PUBLICATION_CALL_LOG: log, PUBLICATION_WAIT_LOG: waits, PUBLICATION_FAILURES: String(failures) },
                stdio: 'pipe',
            });
            if (failures === 6) expect(run).toThrow();
            else run();
            const calls = fs.readFileSync(log, 'utf8').trim().split('\n');
            expect(calls).toEqual(Array(Math.min(failures + 1, 6)).fill('run verify-tornado-publication'));
            const delays = fs.existsSync(waits) ? fs.readFileSync(waits, 'utf8').trim().split('\n') : [];
            expect(delays).toEqual(Array(Math.min(failures, 5)).fill('10'));
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
});

describe('AWS data sync configuration', () => {
    it.each([
        ['sync-temperatures.yml', 'AWS_TEMPERATURE_SYNC_ROLE_ARN', 'TEMPERATURE_DATA_CDN_ID'],
        ['sync-tornadoes.yml', 'AWS_TORNADO_SYNC_ROLE_ARN', 'TORNADO_DATA_CDN_ID'],
    ])('checks required AWS settings before %s starts work', (filename, roleVariable, distributionVariable) => {
        const { env, steps } = parse(readRepoFile(`.github/workflows/${filename}`)).jobs.sync;
        const [check] = steps;
        expect(check.name).toBe('Validate AWS sync configuration');
        expect(check).not.toHaveProperty('if');
        expect(env.AWS_SYNC_ROLE_ARN).toBe(`\${{ vars.${roleVariable} }}`);
        expect(env[distributionVariable]).toBe('${{ secrets.TEMP_DATA_CLOUDFRONT_ID }}');

        const run = (role: string, distribution: string) => execFileSync('bash', ['-e', '-c', check.run], {
            env: { ...process.env, AWS_SYNC_ROLE_ARN: role, [distributionVariable]: distribution },
            encoding: 'utf8',
            stdio: 'pipe',
        });
        expect(() => run('', 'EXAMPLEID')).toThrow(`Set the ${roleVariable} repository variable`);
        expect(() => run('example-role', '')).toThrow('Set the TEMP_DATA_CLOUDFRONT_ID repository secret');
        expect(run('example-role', 'EXAMPLEID')).toBe('');
    });

    it.each([
        ['sync-temperatures.yml', 'recent-only', 'TEMPERATURE_DATA_CDN_ID', ['/stations.json', '/recentRecords.json', '/daily/*']],
        ['sync-temperatures.yml', 'full', 'TEMPERATURE_DATA_CDN_ID', [
            '/stations.json', '/recentRecords.json', '/daily/*', '/countyRecords.json', '/stateRecords.json', '/climateTrends.json', '/summary.json',
        ]],
        ['sync-tornadoes.yml', 'tornado', 'TORNADO_DATA_CDN_ID', ['/tornadoes/*']],
    ])('requests the exact CloudFront paths for %s in %s mode', (filename, mode, distributionVariable, paths) => {
        const { steps } = parse(readRepoFile(`.github/workflows/${filename}`)).jobs.sync;
        const invalidation = steps.find((step: { name: string }) => step.name === 'Invalidate CloudFront cache');
        expect(invalidation).not.toHaveProperty('if');
        const script = [
            'aws() { printf "aws:%s\\n" "$@"; }',
            invalidation.run.replaceAll('${{ steps.mode.outputs.label }}', mode),
        ].join('\n');
        const output = execFileSync('bash', ['-e', '-c', script], {
            env: { ...process.env, [distributionVariable]: 'EXAMPLEID' }, encoding: 'utf8',
        });
        const argumentsPassed = output.split('\n').filter(line => line.startsWith('aws:')).map(line => line.slice(4));
        expect(argumentsPassed).toEqual(['cloudfront', 'create-invalidation', '--distribution-id', 'EXAMPLEID', '--paths', ...paths]);
    });
});

describe('dependency installation contracts', () => {
    it('runs type checking with the compiler required by the lint adapter', () => {
        const help = execFileSync('npm', ['run', 'typecheck', '--', '--help'], { cwd: repoRoot, encoding: 'utf8' });
        expect(help).toContain(`Version ${ts.version}`);
    });

    it.each(['sync-temperatures.yml', 'sync-tornadoes.yml'])('authenticates %s with its checked OIDC role', filename => {
        const source = readRepoFile(`.github/workflows/${filename}`);
        const workflow = parse(source);
        expect(workflow.permissions['id-token']).toBe('write');
        const credentialSteps = workflow.jobs.sync.steps.filter((step: { uses?: string }) =>
            step.uses?.startsWith('aws-actions/configure-aws-credentials@'));
        expect(credentialSteps).toHaveLength(1);
        const [oidc] = credentialSteps;
        expect(oidc).not.toHaveProperty('if');
        expect(oidc.uses).toMatch(/^aws-actions\/configure-aws-credentials@[a-f0-9]{40}$/);
        expect(oidc.with['role-to-assume']).toBe('${{ env.AWS_SYNC_ROLE_ARN }}');
        expect(oidc.with['role-duration-seconds']).toBe(filename.includes('temperatures')
            ? '${{ inputs.repair_monthly_archives == true && 10800 || 3600 }}' : 3600);
        expect(oidc.with).not.toHaveProperty('aws-access-key-id');
        expect(oidc.with).not.toHaveProperty('aws-secret-access-key');
        expect(source).not.toMatch(/\bAWS_(?:ACCESS_KEY_ID|SECRET_ACCESS_KEY)\b/);
    });

    it('uses the configured npm version before npm ci in every workflow job', () => {
        const workflowFiles = fs.readdirSync(path.join(repoRoot, '.github/workflows'))
            .filter((filename) => /\.ya?ml$/.test(filename));
        let checkedJobs = 0;
        for (const filename of workflowFiles) {
            const workflow = parse(readRepoFile(`.github/workflows/${filename}`)) as {
                jobs: Record<string, { steps?: Array<{ run?: string }> }>;
            };
            for (const [jobName, job] of Object.entries(workflow.jobs)) {
                const commands = (job.steps ?? []).flatMap((step) => step.run ? [step.run] : []);
                const dependencyIndex = commands.findIndex((command) => /\bnpm ci\b/.test(command));
                if (dependencyIndex < 0) continue;
                const npmIndex = commands.indexOf(npmInstallCommand);
                expect(npmIndex, `${filename}: ${jobName}`).toBeGreaterThanOrEqual(0);
                expect(npmIndex, `${filename}: ${jobName}`).toBeLessThan(dependencyIndex);
                checkedJobs += 1;
            }
        }
        expect(checkedJobs).toBeGreaterThan(0);
    });

    it('keeps paired dependencies aligned and does not override the router major', () => {
        const manifest = JSON.parse(readRepoFile('package.json'));
        expect(manifest.dependencies.react).toBe(manifest.dependencies['react-dom']);
        expect(manifest.devDependencies.vitest).toBe(manifest.devDependencies['@vitest/coverage-v8']);
        expect(manifest.overrides ?? {}).not.toHaveProperty('react-router');
        expect(manifest.devDependencies.typescript).toMatch(/^~6\.0\.\d+$/);
    });

    it('declares the supported Node lines and the npm major used by automated builds', () => {
        const manifest = JSON.parse(readRepoFile('package.json'));
        expect(manifest.packageManager).toMatch(/^npm@12\.\d+\.\d+$/);
        expect(manifest.engines.npm).toBe('>=12.2 <13');
        expect(manifest.engines.node).toBe('^22.23.5 || ^24.22.3 || ^26.13.1');
    });
});

describe('Amplify response headers', () => {
    it('stops the build if the HTTP policy lacks a required media rule or camera origin', () => {
        expect(() => cameraPolicy("default-src 'self'")).toThrow('Missing img-src');
        expect(() => cameraPolicy("img-src 'self'")).toThrow('Missing img-src camera origin');
        const images = cameraImageSources.map(source => new URL(source).origin);
        const policy = `img-src 'self' ${images.join(' ')};`;
        expect(() => cameraPolicy(policy)).toThrow('Missing frame-src');
        expect(() => cameraPolicy(policy + " frame-src 'self'")).toThrow('Missing frame-src camera origin');
    });

    it('allows the configured analytics, data, and map providers', () => {
        const config = parse(readRepoFile('customHttp.yml')) as {
            customHeaders: Array<{
                pattern: string;
                headers: Array<{ key: string; value: string }>;
            }>;
        };
        const wildcardHeaders = config.customHeaders.find(({ pattern }) => pattern === '**')?.headers;
        const policy = wildcardHeaders?.find(({ key }) => key === 'Content-Security-Policy')?.value;
        const imageSources = policy?.match(/img-src ([^;]+)/)?.[1];
        const connectSources = policy?.match(/connect-src ([^;]+)/)?.[1];

        expect(policy).toContain("script-src 'self' 'unsafe-eval' https://cloud.umami.is");
        expect(imageSources).toContain('https://data.rsmb.tv');
        expect(policy).toContain("media-src 'self' https://data.rsmb.tv");
        expect(imageSources).toContain('https://tile.openstreetmap.org');
        expect(imageSources).toContain('https://tile.opentopomap.org');
        expect(imageSources).toContain('https://tiles.mapterhorn.com');
        expect(imageSources).toContain('https://ibasemaps-api.arcgis.com');
        expect(imageSources).toContain('https://planetarycomputer.microsoft.com');
        const origins = (paths: string[]) => [...new Set(paths.map(path => new URL(path).origin))].sort();
        expect(policy?.match(/frame-src ([^;]+)/)?.[1]).toBe(["'self'", ...origins(cameraFrameSources)].join(' '));
        expect(imageSources?.split(/\s+/)).toEqual(expect.arrayContaining(origins(cameraImageSources)));
        expect(policy).not.toMatch(/powdercam|webcams\.tirol|asfinag|snowgatecameras/);
        const bytes = wildcardHeaders!.reduce((total, { key, value }) => total + Buffer.byteLength(key + ': ' + value + '\r\n'), 0);
        // Leave room for the CDN, content type, cache policy and deployment headers.
        expect(bytes).toBeLessThan(14 * 1024);
        expect(imageSources?.split(/\s+/)).toEqual(expect.arrayContaining([
            'https://www.drivebc.ca/images/',
            'https://www.tripcheck.com/roadcams/cams/',
            mdtImageRoot, alaskaImageRoot, fintrafficImages, mobilitatImages, wyomingImagePath, michiganImages, michiganRwis, newMexicoImagePath, ...Object.values(publicCameraRoots),
            ...Object.values(roadMapImageRoots),
            ...Object.values(cameraListOrigins).map(origin => origin + '/map/Cctv/'),
            'https://cocam.carsprogram.org/Cellular/', 'https://cocam.carsprogram.org/Snapshots/',
            ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(id => `https://cwwp2.dot.ca.gov/data/d${id}/cctv/image/`),
            ...['nc', 'nw', 'sc', 'SC', 'sw', 'orflow', 'ORFlow', 'rweather', 'spokane'].map(region => `https://images.wsdot.wa.gov/${region}/`),
        ]));
        for (const sources of [imageSources, connectSources]) {
            expect(sources?.split(/\s+/)).toEqual(expect.arrayContaining([naipEndpoint, usgsTiles]));
        }
        expect(imageSources).toContain('https://tiles.openfreemap.org');
        expect(imageSources?.split(/\s+/)).toContain(snowDepthTileEndpoint);
        expect(connectSources).toContain('https://cloud.umami.is');
        expect(connectSources).toContain('https://gateway.umami.is');
        expect(connectSources).toContain('https://data.rcc-acis.org');
        expect(connectSources).toContain('https://data.rsmb.tv');
        expect(connectSources?.split(/\s+/)).toContain('https://api.open-meteo.com/v1/forecast');
        expect(connectSources).toContain('https://demotiles.maplibre.org');
        expect(connectSources).toContain('https://tile.openstreetmap.org');
        expect(connectSources).toContain('https://tile.opentopomap.org');
        expect(connectSources).toContain('https://tiles.mapterhorn.com');
        expect(connectSources).toContain('https://ibasemaps-api.arcgis.com');
        expect(connectSources).toContain('https://planetarycomputer.microsoft.com');
        expect(connectSources).toContain('https://tiles.openfreemap.org');
        expect(connectSources?.split(/\s+/)).toContain(snowDepthTileEndpoint);
    });
});

describe('Amplify domain', () => {
    it('preserves every generated project preview format instead of rewriting it to HTML', () => {
        const config = readRepoFile('infra/main.tf');
        const source = config.match(
            /custom_rule \{[^}]*?source\s*=\s*"([^"]+)"[^}]*?target\s*=\s*"\/index\.html"/,
        )?.[1];
        expect(source).toBeDefined();
        const rule = JSON.parse('"' + source + '"') as string;
        const rewrite = new RegExp(rule.slice(2, -2));
        expect(rewrite.test('/projects/flights/map')).toBe(true);
        expect(rewrite.test('/unregistered.custom-format')).toBe(true);
        const previews = JSON.parse(readRepoFile('src/content/project-previews.json')) as Record<string, {
            src: string; srcSet: string; avifSrcSet?: string;
        }>;
        for (const image of Object.values(previews)) {
            const candidates = [image.src, ...[image.srcSet, image.avifSrcSet ?? '']
                .flatMap(set => set.split(',').filter(Boolean).map(candidate => candidate.trim().split(/\s+/)[0]))];
            for (const candidate of candidates) expect(rewrite.test(candidate), candidate).toBe(false);
        }
    });

    it('serves JavaScript module assets without the SPA rewrite', () => {
        const config = readRepoFile('infra/main.tf');
        const spaRewrite = config.match(
            /custom_rule \{[^}]*?source\s*=\s*"([^"]+)"[^}]*?target\s*=\s*"\/index\.html"/,
        )?.[1];

        expect(spaRewrite).toBeDefined();
        expect(spaRewrite?.match(/\(css\|([^)]+)\)/)?.[1].split('|')).toContain('mjs');
        expect(spaRewrite?.match(/\(css\|([^)]+)\)/)?.[1].split('|')).toContain('mp4');
        expect(spaRewrite?.match(/\(css\|([^)]+)\)/)?.[1].split('|')).toContain('webmanifest');
    });

    it('uses an Amplify-managed certificate for the hosted domain', () => {
        const config = readRepoFile('infra/main.tf');
        const domainAssociation = config.match(
            /resource "aws_amplify_domain_association" "rsmbtv" \{([\s\S]*?)\n\}/,
        )?.[1];

        expect(domainAssociation).toBeDefined();
        expect(domainAssociation).toMatch(/certificate_settings\s*\{[\s\S]*?type\s*=\s*"AMPLIFY_MANAGED"/);
        expect(domainAssociation).not.toContain('custom_certificate_arn');
    });
});
