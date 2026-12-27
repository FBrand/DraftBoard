/**
 * The backup file: the published data as this person sees it, their own changes,
 * their drafts and settings. One layout for every version; no backend in it.
 */
import { device } from '../data/device';
import { repository } from '../data/repository';
import { readEverything } from '../data/everything';
import { answers, backToLive, keepFileData, showingFile } from '../data/restored';
import { isExpertNow, ownArea } from '../data/sessionRecords';
import { ownedKeys, isOwnedKey } from './appStorage';

export const FILE_VERSION = 2;
const DAY = 86_400_000;
// The last full read, so that a second file the same day costs no reads.
const READ = ['full', 'data', ''];

export const fileData = () => showingFile();
export const leaveFileData = () => backToLive();

/** What the page holds, without reading anything. */
function held() {
    const data = {};
    repository.collections().forEach((path) => {
        const docs = repository.published(path);
        if (Object.keys(docs).length) data[path] = docs;
    });
    return data;
}

async function published(here) {
    if (here) return { data: held(), missing: ['everything this page had not read'] };
    const last = device.get(...READ);
    if (last && last.who === repository.identity() && Date.now() - last.at < DAY) {
        return { data: { ...last.data, ...held() }, missing: [] };
    }
    const out = await readEverything();
    if (!out.missing.length) await device.put(...READ, { at: Date.now(), who: repository.identity(), data: out.data });
    return out;
}

const records = prefix => device.records().filter(({ key: [area] }) => area.startsWith(prefix));

/** The file as text. `here`: only what the page holds, for when the database is out of reach. */
export async function backupFile({ here = false } = {}) {
    const { data, missing } = await published(here);
    const own = {}, drafts = {};
    records('mine:').forEach(({ key: [, path, id], doc }) => { (own[path] ??= {})[id] = doc; });
    records('draft').forEach(({ key: [, season], doc }) => { drafts[season] = doc; });
    const settings = Object.fromEntries(ownedKeys().map(k => [k, localStorage.getItem(k)]));
    return JSON.stringify({
        format: 'draftboard-session',
        version: FILE_VERSION,
        exportedAt: new Date().toISOString(),
        owner: { id: repository.identity(), expert: repository.isExpert() },
        missing, data, own, drafts, settings,
    }, null, 1);
}

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const BAD = ['__proto__', 'constructor', 'prototype'];

/** A collection path: an odd number of plain segments. */
const isPath = p => p.split('/').length % 2 === 1 && p.split('/').every(s => s && !BAD.includes(s));

/** `{path: {id: doc}}`, or a throw: nothing is written from a file that is not whole. */
function collections(value, { gone = false } = {}) {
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
 * from here: only their drafts and settings.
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

    const puts = [];
    const gone = records('draft').map(({ key }) => ({ key, gone: true }));
    if (!expert) {
        const area = ownArea();
        gone.push(...records('mine:').map(({ key }) => ({ key, gone: true })));
        Object.entries(rename(own)).forEach(([path, docs]) => Object.entries(docs)
            .forEach(([id, doc]) => puts.push({ key: [area, path, id], doc })));
    }
    Object.entries(drafts).forEach(([season, doc]) => puts.push({ key: ['draft', season, ''], doc }));

    const fromFile = !expert && Object.keys(data).length && (useData || !await answers(remote));
    const kept = new Set(puts.map(p => JSON.stringify(p.key)));
    await device.write([...gone.filter(g => !kept.has(JSON.stringify(g.key))), ...puts]);
    if (device.problem()) throw new Error('The file could not be stored (is the browser full?).');
    if (fromFile) await keepFileData(rename(data), { at: parsed.exportedAt, chosen: useData });

    Object.entries(parsed.settings ?? {}).filter(([k, v]) => isOwnedKey(k) && typeof v === 'string').forEach(([k, v]) => {
        try { localStorage.setItem(k, v); } catch { /* a setting that cannot be kept is a setting at its default */ }
    });
    return { fromFile };
}
