import { readFile } from 'node:fs/promises';
import { z } from 'zod';

const diagnosticsSchema = z.object({
    run: z.object({
        resortReportPolls: z.object({
            attempted: z.int().nonnegative(),
            accepted: z.int().nonnegative(),
        }),
    }),
});

try {
    const [file, extra] = process.argv.slice(2);
    if (!file || extra) throw Error('Supply one ski conditions diagnostics file.');
    const diagnostics = diagnosticsSchema.safeParse(JSON.parse(await readFile(file, 'utf8')));
    if (!diagnostics.success) throw Error('Invalid resort report polling diagnostics.');

    const { attempted, accepted } = diagnostics.data.run.resortReportPolls;
    if (accepted > attempted) throw Error('Accepted resort report polls exceed attempts.');
    if (attempted === 0) throw Error('The collector did not attempt any resort report polls.');

    console.log(`Accepted ${accepted} of ${attempted} resort report polls.`);
    if (accepted === 0) throw Error('No resort report source supplied an accepted response.');
} catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
}
