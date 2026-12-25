/** What kind of store this is, and who is at the screen. */
import { repository } from '../data/repository';
import { backendName } from '../data/backend';

/** A shared store, where others work at the same time. */
export const isShared = () => repository.isLive();
export const isSharedBuild = () => backendName() === 'firebase';
export const myId = () => repository.identity();
