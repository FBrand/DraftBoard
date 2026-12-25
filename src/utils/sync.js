/** Whether this person's work has reached the store, and what to do when it has not. */
import { repository } from '../data/repository';

export const syncState = () => repository.syncState();
export const followSync = fn => repository.onSyncChange(fn);
export const followWriteErrors = fn => repository.onWriteError(fn);
export const hasUnread = () => repository.hasUnread();
export const sendStranded = () => repository.sendStranded();
export const discardStranded = () => repository.discardStranded();
export const retryNow = () => repository.retryNow();
export const discardRefused = () => repository.discardRefused();
