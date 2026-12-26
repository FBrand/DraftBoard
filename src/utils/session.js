/** What kind of store this is, and who is at the screen. */
import { repository } from '../data/repository';
import { backendName } from '../data/backend';

/** Where nobody can, everybody is a viewer. */
export const canSignIn = () => repository.canSignIn();
/** A shared store, where others work at the same time. */
export const isShared = () => repository.isLive();
export const isSharedBuild = () => backendName() === 'firebase';
export const myId = () => repository.identity();
/** What is wrong with the data, where the store can tell: {list, failure}, or null. */
export const dataReport = () => repository.adapter.report ?? null;
