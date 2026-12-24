import MagicString from 'magic-string';
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

const reviewedSources = {
    'three-globe': 'c68fef93a3b7052ab75d49c10821bf2eccf4bf265da93021ff45d082d847baa9',
    'three-render-objects': '4bcf39bb39bd0683b475c4a1c78f4a9b818e76460af93590b747154f02a8c49d',
} as const;

export function specializeGlobeSource(code: string, id: string) {
    const normalizedId = id.replaceAll('\\', '/');
    const dependency = (Object.keys(reviewedSources) as Array<keyof typeof reviewedSources>)
        .find(name => normalizedId.endsWith(`/${name}/dist/${name}.mjs`));
    if (!dependency) return null;
    // Marker matches alone cannot detect a changed algorithm behind the same interface.
    if (createHash('sha256').update(code).digest('hex') !== reviewedSources[dependency]) {
        throw new Error(`Unreviewed ${dependency} source. Review the upstream changes and WebGL adapter before updating its approved hash.`);
    }
    const output = new MagicString(code);
    if (dependency === 'three-globe') {
        // Only the optional hex-bin and hex-polygon layers use H3. Flights renders
        // points and arcs. Fail explicitly if a future layer requires that library.
        const h3Import = "import { latLngToCell, cellToLatLng, cellToBoundary, polygonToCells } from 'h3-js';";
        const h3Start = code.indexOf(h3Import);
        output.overwrite(h3Start, h3Start + h3Import.length,
            `function unsupportedHexLayer() { throw new Error('The Flights renderer does not support H3 layers'); }
const latLngToCell = unsupportedHexLayer, cellToLatLng = unsupportedHexLayer,
    cellToBoundary = unsupportedHexLayer, polygonToCells = unsupportedHexLayer;`);
        const kernelStart = code.indexOf('const computeGeoKde = async ');
        const kernelEnd = code.indexOf('  return kdeVals;\n};', kernelStart);
        output.overwrite(kernelStart, kernelEnd + '  return kdeVals;\n};'.length,
            'const computeGeoKde = async (coords, data = [], options = {}) => coords.map(point => getGeoKDE(point, data, options));');
        for (const statement of [
            "import { StorageInstancedBufferAttribute, WebGPURenderer } from 'three/webgpu';",
            "import * as tsl from 'three/tsl';",
        ]) {
            const start = code.indexOf(statement);
            output.remove(start, start + statement.length);
        }
    } else {
        const selection = 'useWebGPU ? WebGPURenderer : three.WebGLRenderer';
        const gpuImport = "import { WebGPURenderer } from 'three/webgpu';";
        const start = code.indexOf(selection);
        const importStart = code.indexOf(gpuImport);
        output.overwrite(start, start + selection.length, 'three.WebGLRenderer');
        output.remove(importStart, importStart + gpuImport.length);
        const controls = `state.controls = new (isClass(controlType) ? controlType : {
      trackball: TrackballControls,
      arcball: ArcballControls,
      orbit: OrbitControls,
      fly: FlyControls
    }[controlType])`;
        const controlsStart = code.indexOf(controls);
        output.overwrite(controlsStart, controlsStart + controls.length,
            `if (controlType !== 'orbit') throw new Error('The Flights renderer supports only orbit controls');
    state.controls = new OrbitControls`);
        for (const control of ['Trackball', 'Arcball', 'Fly']) {
            const statement = `import { ${control}Controls } from 'three/addons/controls/${control}Controls.js';`;
            const controlImportStart = code.indexOf(statement);
            output.remove(controlImportStart, controlImportStart + statement.length);
        }
    }
    return { code: output.toString(), map: output.generateMap({ source: id, includeContent: true, hires: true }) };
}

/** Use WebGL, orbit controls, and the CPU heatmap fallback required by this site. */
export function globeWebglPlugin(): Plugin {
    return {
        name: 'globe-webgl',
        transform: {
            filter: { id: /\/(?:three-render-objects\/dist\/three-render-objects|three-globe\/dist\/three-globe)\.mjs$/ },
            handler(code, id) {
                return specializeGlobeSource(code, id);
            },
        },
    };
}
