import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import mdx from '@mdx-js/rollup'
import rehypeShiki from '@shikijs/rehype'
import remarkFrontmatter from 'remark-frontmatter'
import { remarkTripChapters } from './scripts/remark-trip-chapters.ts'
import { tailwindWithSourceMaps } from './scripts/tailwind-source-maps.ts'
import { tripContentPlugin } from './scripts/trip-content-plugin.ts'
import { globeWebglPlugin } from './scripts/globe-webgl-plugin.ts'
import { publicAssetsPlugin } from './scripts/public-assets-plugin.ts'
import { siteSearchPlugin } from './scripts/site-search-plugin.ts'
import { skiDrivingDevPlugin } from './scripts/ski-conditions-dev-plugin.ts'
import { skiDrivingDataPlugin } from './scripts/ski-driving-data-plugin.ts'
import { skiAssetsRoot } from './scripts/ski-asset-files.ts'
import { skiAssetsPlugin } from './scripts/ski-assets-plugin.ts'
import { skiCatalogPlugin } from './scripts/ski-catalog-plugin.ts'
import { skiMountainDataPlugin } from './scripts/ski-mountain-data-plugin.ts'
import { skiVisitorDataPlugin } from './scripts/ski-visitor-data-plugin.ts'
import { cameraPolicyPlugin } from './scripts/camera-policy.ts'
import packageMetadata from './package.json' with { type: 'json' }

const buildDate = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export default defineConfig(({ mode, command }) => {
  const localEnv = loadEnv(mode, process.cwd(), '');
  const cartoKey = [process.env.VITE_CARTO_API_KEY, process.env.CARTO_API_KEY, localEnv.VITE_CARTO_API_KEY, localEnv.CARTO_API_KEY]
    .map(value => value?.trim()).find(Boolean) ?? '';
  const skiConditionsMode = command === 'serve' && mode !== 'test'
    ? process.env.VITE_SKI_CONDITIONS_LOCAL ?? localEnv.VITE_SKI_CONDITIONS_LOCAL ?? '1'
    : '0';
  const skiDrivingMode = command === 'serve' && mode !== 'test'
    ? process.env.VITE_SKI_DRIVING_LOCAL ?? localEnv.VITE_SKI_DRIVING_LOCAL ?? '1'
    : '0';
  if (command === 'build' && mode !== 'trip-test' && mode !== 'test' && !cartoKey) {
    throw new Error('Set CARTO_API_KEY (a browser-restricted CARTO Basemaps key) before building the site.');
  }
  return ({
  base: '/',
  // The build tests also start Vite in development mode with a smaller dependency set.
  cacheDir: process.env.VITEST ? 'node_modules/.vite-vitest' : undefined,
  define: {
    __BUILD_DATE__: JSON.stringify(buildDate),
    __BUILD_VERSION__: JSON.stringify(packageMetadata.version),
    __BUILD_REVISION__: JSON.stringify(process.env.AWS_COMMIT_ID || process.env.GITHUB_SHA || 'local'),
    'import.meta.env.VITE_CARTO_API_KEY': JSON.stringify(cartoKey),
    'import.meta.env.VITE_SKI_CONDITIONS_LOCAL': JSON.stringify(skiConditionsMode),
    'import.meta.env.VITE_SKI_DRIVING_LOCAL': JSON.stringify(skiDrivingMode),
  },
  plugins: [
    mdx({
      remarkPlugins: [remarkFrontmatter, remarkTripChapters],
      rehypePlugins: [[rehypeShiki, { theme: 'github-dark-default' }]],
    }),
    react(),
    globeWebglPlugin(),
    cameraPolicyPlugin(),
    tripContentPlugin(),
    siteSearchPlugin(),
    publicAssetsPlugin(),
    skiAssetsPlugin({
      root: skiAssetsRoot(process.env.SKI_ASSETS_ROOT ?? localEnv.SKI_ASSETS_ROOT),
      releaseUrl: process.env.SKI_ASSETS_BASE_URL ?? localEnv.SKI_ASSETS_BASE_URL,
      includeInBuild: command === 'build' && mode !== 'trip-test' && mode !== 'test',
    }),
    skiCatalogPlugin(),
    skiMountainDataPlugin(),
    skiVisitorDataPlugin(),
    skiDrivingDataPlugin(),
    skiDrivingDevPlugin(skiDrivingMode === '1', process.env.UDOT_API_KEY ?? localEnv.UDOT_API_KEY),
    tailwindWithSourceMaps(),
  ],
  assetsInclude: ['**/*.glb'],
  optimizeDeps: {
    exclude: ['maplibre-gl'],
  },
  dev: {
    sourcemap: { css: true },
  },
  css: {
    transformer: 'lightningcss',
  },
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.collector/**', '**/.cache/ski-status-private/**'] },
    watch: {
      ignored: ['**/.collector/**', '**/coverage/**', '**/test-results/**', '**/test-results-trips/**', '**/playwright-report/**'],
    },
  },
  build: {
    copyPublicDir: mode !== 'trip-test',
    sourcemap: 'hidden',
    chunkSizeWarningLimit: 1400,
    rolldownOptions: {
      // Cache the catalog separately. Only the ski route imports this entry.
      input: { index: 'index.html', 'ski-catalog': 'src/features/ski-status/catalog.ts' },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.{ts,tsx}'],
  },
  });
})
