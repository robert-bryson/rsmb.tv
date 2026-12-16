import type { ConditionsStore } from '../../projects/ski-status/scripts/conditions-store';

export function memoryStore() {
    const files = new Map<string, Buffer>();
    const store: ConditionsStore = {
        async read(file) {
            const body = files.get(file);
            return body && { body };
        },
        async write(file, body) { files.set(file, body); },
        async commit(body) { files.set('manifest.json', body); },
    };
    return { files, store };
}
