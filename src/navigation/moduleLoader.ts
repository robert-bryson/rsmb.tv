/** Share preparation with navigation, without retaining a rejected application promise. */
export function moduleLoader<T>(load: () => Promise<T>) {
    let pending: Promise<T> | undefined;
    let ready: T | undefined;
    function request() {
        if (!pending) {
            pending = Promise.resolve().then(load);
            void pending.then(value => {
                ready = value;
            }, () => {
                pending = undefined;
            });
        }
        return pending;
    }
    request.peek = () => ready;
    return request;
}

/** Await every started branch, including when a sibling fails early. */
export async function settlePreparation(tasks: Promise<unknown>[]) {
    const results = await Promise.allSettled(tasks);
    const failed = results.find(result => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
}
