/** Own work filed under one name, moved to another. */
import { device } from './device';
import { renamed } from '../utils/backupFile';

export async function adoptWork(from, to) {
    const theirs = device.records('mine').filter(r => JSON.stringify([r.key, r.doc]).includes(from));
    if (!from || from === to || !theirs.length) return false;
    await device.write(theirs.flatMap(({ key, doc }) => [
        { key, gone: true },
        { key: key.map(part => renamed(part, from, to)), doc: renamed(doc, from, to) },
    ]));
    return !device.problem();
}
