/** Whether this person's work has reached the store, and what to do when it has not. */
import { repository } from '../data/repository';

export const syncState = () => repository.syncState();
export const followSync = fn => repository.onSyncChange(fn);
export const followWriteErrors = fn => repository.onWriteError(fn);
export const hasUnread = () => repository.hasUnread();
export const rereadUnread = () => repository.rereadUnread();
export const retryNow = () => repository.retryNow();
export const discardRefused = () => repository.discardRefused();

/** The person's changes that are waiting or refused, and those only on their way. */
const open = () => {
    const all = repository.unsent();
    const held = all.filter(w => w.refused || repository.isQueued(w.collection, w.id)).length;
    return { held, onWay: all.length - held };
};

/**
 * How many changes have not reached the database, asked before signing out. Where
 * the only ones are on their way they are given a moment: the app writes on its
 * own after opening, and nobody is to be asked about that.
 */
export async function unsentBeforeLeaving(patience = 3000) {
    const now = open();
    if (!now.held && now.onWay) {
        await new Promise((resolve) => {
            let stop = null;
            const done = () => { clearTimeout(timer); stop?.(); resolve(); };
            const timer = setTimeout(done, patience);
            stop = followSync(() => { const then = open(); if (then.held || !then.onWay) done(); });
        });
    }
    const left = open();
    return left.held + left.onWay;
}
