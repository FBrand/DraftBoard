import { repository } from './repository';

// Offline a write is never answered.
const PATIENCE = 20_000;

/** A write that must be there: it is, or this throws. */
export async function landed(paths, write) {
    let timer, late = false;
    await Promise.race([
        // Not every writer hands back its write: waited for here until none is on its way.
        (async () => { await write(); while (!late && repository.isSending(paths)) await new Promise(r => setTimeout(r, 20)); })(),
        new Promise((_, reject) => {
            timer = setTimeout(() => {
                late = true;
                reject(Object.assign(new Error('the database did not answer'), { unanswered: true }));
            }, PATIENCE);
        }),
    ]).finally(() => clearTimeout(timer));
    if (!repository.isLanded(paths)) throw new Error('the database did not take it');
}
