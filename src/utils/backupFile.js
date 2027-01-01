/**
 * The backup file: the published data as this person sees it, their own changes,
 * their drafts and settings. One layout for every version; no backend in it.
 */
import { device } from '../data/device';
import { repository } from '../data/repository';
import { readEverything } from '../data/everything';
import { answers, backToLive, keepFileData, showingFile } from '../data/restored';
import { isExpertNow } from '../data/sessionRecords';
import { isRemovedBoard } from '../data/fieldNames';
import { ownDrafts, ownDraftRead, restoreOwnDraft } from '../data/ownDraft';
import { backupCopy } from '../data/backupCopy';
import { ownedKeys, isSettingKey, writeSettings } from './appStorage';
import { setSessionTeam } from './appSettings';

export const FILE_VERSION = 2;

export const fileData = () => showingFile();
export const leaveFileData = () => backToLive();

/** The saved copy with what the page holds over it, document by document; nothing is read. */
function held(last) {
    const data = { ...(last?.copy ?? {}) };
    const at = { ...(last?.at ?? {}) };
    repository.collections().forEach((path) => {
        data[path] = { ...(data[path] ?? {}), ...repository.published(path) };
        // Read, not only written to: what it holds is whole records.
        if (repository.hasRead(path)) at[path] = repository.readAt(path) ?? Date.now();
    });
    return {
        data: Object.fromEntries(Object.entries(data).filter(([, docs]) => Object.keys(docs).length)),
        at,
        missing: ['whatever this page and earlier files had not read'],
    };
}

async function published(here) {
    // A file's data is shown: it goes out with that file's date, and the copy of
    // the store's is neither read nor written.
    const file = showingFile();
    if (file) {
        const out = await readEverything();
        return { ...out, at: Object.fromEntries(Object.keys(out.data).map(p => [p, Date.parse(file.at)])) };
    }
    const kept = await backupCopy.read();
    // Somebody else sees other things.
    const last = kept?.who === repository.identity() ? kept : null;
    if (here) return held(last);
    const out = await readEverything({ saved: last?.copy, at: last?.at });
    await backupCopy.write({ who: repository.identity(), copy: out.copy, at: out.at });
    return out;
}

/** The file as text. `here`: only what the page holds, for when the database is out of reach. */
export async function backupFile({ here = false } = {}) {
    const { data, at = {}, missing } = await published(here);
    // A deleted board is in no backup.
    if (data.boards) data.boards = Object.fromEntries(Object.entries(data.boards).filter(([, board]) => !isRemovedBoard(board)));
    const read = Object.fromEntries(Object.keys(data).filter(p => at[p]).map(p => [p, new Date(at[p]).toISOString()]));
    const own = {};
    const drafts = await ownDrafts({ read: !here });
    if (!ownDraftRead()) missing.push('your own drafts');
    device.records('mine').forEach(({ key: [, path, id], doc }) => { (own[path] ??= {})[id] = doc; });
    const settings = Object.fromEntries(ownedKeys().filter(isSettingKey).map(k => [k, localStorage.getItem(k)]));
    return JSON.stringify({
        format: 'draftboard-session',
        version: FILE_VERSION,
        exportedAt: new Date().toISOString(),
        owner: { id: repository.identity(), expert: repository.isExpert() },
        ...(repository.isExpert() ? { note: 'Other experts’ private boards are not in this file: each backs up their own.' } : {}),
        missing, read, data, own, drafts, settings,
        // What the database does not hold: see utils/restore.
        unsent: repository.unsent(),
    }, null, 1);
}

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const BAD = ['__proto__', 'constructor', 'prototype'];

/** A collection path: an odd number of plain segments. */
const isPath = p => p.split('/').length % 2 === 1 && p.split('/').every(s => s && !BAD.includes(s));

/** `{path: {id: doc}}`, or a throw: nothing is written from a file that is not whole. */
export function collections(value, { gone = false } = {}) {
    const ok = isObject(value) && Object.entries(value).every(([path, docs]) => isPath(path) && isObject(docs)
        && Object.entries(docs).every(([id, doc]) => !BAD.includes(id) && !id.includes('/') && (isObject(doc) || (gone && doc === null))));
    if (!ok) throw new Error('The session file is damaged. Nothing was changed.');
    return value;
}

/** `value` with the identity `from` turned into `to`, wherever it stands. */
export function renamed(value, from, to) {
    if (typeof value === 'string') {
        if (value === from) return to;
        if (value.includes('/')) return value.split('/').map(part => (part === from ? to : part)).join('/');
        return value.endsWith(`_${from}`) ? `${value.slice(0, -from.length)}${to}` : value;
    }
    if (Array.isArray(value)) return value.map(v => renamed(v, from, to));
    if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [renamed(k, from, to), renamed(v, from, to)]));
    return value;
}

/**
 * Takes a version 2 file. A signed-out person gets its own changes as theirs,
 * and its published data in place of the store's where the store cannot give
 * any, or where they ask (`useData`). An expert's published work is not written
 * from here: only their drafts and settings, and those from their own file only.
 */
export async function takeBackup(parsed, { useData = false, remote = repository.adapter } = {}) {
    const data = collections(parsed.data ?? {});
    const own = collections(parsed.own ?? {}, { gone: true });
    const drafts = parsed.drafts ?? {};
    if (!isObject(drafts) || !Object.values(drafts).every(isObject)) throw new Error('The session file is damaged. Nothing was changed.');

    const me = repository.identity();
    const from = parsed.owner?.id;
    const expert = isExpertNow();
    const rename = !expert && from && me && from !== me ? v => renamed(v, from, me) : v => v;

    // Somebody else's draft and settings are not an expert's to take over.
    const theirs = expert && from !== me;
    const puts = [];
    const gone = expert ? [] : device.records('draft').map(({ key }) => ({ key, gone: true }));
    if (!expert) {
        gone.push(...device.records('mine').map(({ key }) => ({ key, gone: true })));
        Object.entries(rename(own)).forEach(([path, docs]) => Object.entries(docs)
            .forEach(([id, doc]) => puts.push({ key: ['mine', path, id], doc })));
    }
    if (!expert) Object.entries(drafts).forEach(([season, doc]) => puts.push({ key: ['draft', season, ''], doc }));
    // An expert's are in the database: the file's are put there, the others stay.
    else if (!theirs) for (const [season, doc] of Object.entries(drafts)) await restoreOwnDraft(season, doc);

    const fromFile = !expert && Object.keys(data).length > 0 && (useData || !await answers(remote));
    const kept = new Set(puts.map(p => JSON.stringify(p.key)));
    if (!await repository.replaceOwn([...gone.filter(g => !kept.has(JSON.stringify(g.key))), ...puts])) {
        throw new Error('The file could not be stored (is the browser full?).');
    }
    if (fromFile && !await keepFileData(rename(data), { at: parsed.exportedAt, chosen: useData })) {
        throw new Error('Your changes were taken. The file\'s data could not be stored (is the browser full?).');
    }

    writeSettings(Object.entries(theirs ? {} : parsed.settings ?? {}).filter(([k, v]) => isSettingKey(k) && typeof v === 'string'));
    // An expert's team is in their record, which the browser's copy does not reach.
    const team = expert && !theirs && parsed.settings?.session_team_v1;
    if (typeof team === 'string') setSessionTeam(team);
    return { fromFile };
}
