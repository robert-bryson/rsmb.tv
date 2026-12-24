import tailwindcss from '@tailwindcss/vite';

// Tailwind 4.3 reads only the legacy CSS flag, even during production builds.
// Adapt its copy of the resolved options until it reads Vite's source map settings.
export function tailwindWithSourceMaps() {
    const plugins = tailwindcss();
    for (const plugin of plugins) {
        const resolve = plugin.configResolved;
        if (typeof resolve !== 'function') continue;
        plugin.configResolved = function (config) {
            const enabled = config.command === 'build' ? Boolean(config.build.sourcemap) : config.dev.sourcemap.css;
            return resolve.call(this, { ...config, css: { ...config.css, devSourcemap: enabled } });
        };
    }
    return plugins;
}
