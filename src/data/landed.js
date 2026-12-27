import { repository } from './repository';

// Offline a write is never answered.
const PATIENCE = 20_000;

/** A write that must be there: it is, or this throws. */
export async function landed(paths, write) {
    let timer;
    await Promise.race([
        write(),
        new Promise((_, reject) => {
            timer = setTimeout(() => reject(Object.assign(new Error('the database did not answer'), { unanswered: true })), PATIENCE);
        }),
    ]).finally(() => clearTimeout(timer));
    if (!repository.isLanded(paths)) throw new Error('the database did not take it');
}
