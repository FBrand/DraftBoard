/** What kind of store this is, and who is at the screen. */
import { repository } from '../data/repository';

/** Where nobody can, everybody is a viewer. */
export const canSignIn = () => repository.canSignIn();
export const myId = () => repository.identity();
/** What is wrong with the data, where the store can tell: {list, failure}, or null. */
export const dataReport = () => repository.adapter.report ?? null;
