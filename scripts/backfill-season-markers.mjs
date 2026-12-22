/**
 * Marks which players each season uses, on a project seeded before the markers
 * existed, then flags the season so clients load only those.
 *
 *   node scripts/backfill-season-markers.mjs --project warroomsuite --key ./service-account.json
 *   ... add --write to change anything; without it nothing is written.
 *   --host 127.0.0.1:8080 runs against the emulator and needs no key.
 *
 * Adds to the markers and never removes, so running it twice does no harm.
 */
import { accessToken } from './seed/serviceToken.mjs';

const args = process.argv.slice(2);
const option = name => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const project = option('--project');
const host = option('--host');
const write = args.includes('--write');
if (!project || (!host && !option('--key'))) throw new Error('Need --project, and --key or --host.');

const base = `${host ? `http://${host}` : 'https://firestore.googleapis.com'}/v1/`;
const root = `projects/${project}/databases/(default)/documents`;
const token = host ? 'owner' : await accessToken(option('--key'));

async function call(url, body) {
    const res = await fetch(base + url, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`${res.status} ${url}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
}

const plain = (v) => {
    if (!v) return null;
    if ('mapValue' in v) return fields(v.mapValue.fields);
    if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(plain);
    if ('integerValue' in v) return Number(v.integerValue);
    return Object.values(v)[0];
};
const fields = f => Object.fromEntries(Object.entries(f ?? {}).map(([k, v]) => [k, plain(v)]));

/** Every document of a collection, as [id, data]. */
async function list(path) {
    const out = [];
    let page = '';
    do {
        const body = await call(`${root}/${path}?pageSize=300${page ? `&pageToken=${page}` : ''}`);
        (body.documents ?? []).forEach(d => out.push([d.name.split('/').pop(), fields(d.fields)]));
        page = body.nextPageToken ?? '';
    } while (page);
    return out;
}

const subcollections = async path => (await call(`${root}/${path}:listCollectionIds`, {})).collectionIds ?? [];

/** A scope's parent document need not exist, so ask for missing ones too. */
async function documentIds(path) {
    const body = await call(`${root}/${path}?showMissing=true&pageSize=300`);
    return (body.documents ?? []).map(d => d.name.split('/').pop());
}

const players = new Map(await list('players'));
const boards = await list('boards');
const seasons = await list('seasons');
const merged = id => (players.get(id)?.g ? merged(players.get(id).g) : id);
const slotIds = data => (data.s ?? []).map(slot => slot?.i).filter(Boolean);

const cast = new Map();
const used = new Map();
const add = (map, id, season) => {
    const key = merged(id);
    if (!players.has(key)) return;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(season);
};

for (const [seasonId, season] of seasons) {
    const pool = new Set();
    for (const [boardId, board] of boards) {
        if (board.s !== seasonId) continue;
        (await list(`boards/${boardId}/entries`)).forEach(([id]) => pool.add(id));
    }
    pool.forEach((id) => { add(cast, id, seasonId); add(used, id, seasonId); });

    for (const [id, p] of players) {
        if (p.y === season.y && (p.k != null || p.u === true)) add(used, id, seasonId);
    }
    for (const stage of await documentIds(`seasons/${seasonId}/charts`)) {
        const at = `seasons/${seasonId}/charts/${stage}`;
        const groups = await subcollections(at);
        const paths = groups.filter(g => g !== 'scopes').map(g => `${at}/${g}`);
        if (groups.includes('scopes')) {
            for (const scope of await documentIds(`${at}/scopes`)) {
                (await subcollections(`${at}/scopes/${scope}`))
                    .forEach(g => paths.push(`${at}/scopes/${scope}/${g}`));
            }
        }
        for (const path of paths) {
            for (const [, data] of await list(path)) {
                [...slotIds(data), ...slotIds(data.cuts ?? {}), ...slotIds(data.reserve ?? {})]
                    .forEach(id => add(used, id, seasonId));
            }
        }
    }
    console.log(`${season.y} (${seasonId}): pool ${pool.size}, used ${[...used.values()].filter(s => s.has(seasonId)).length}`);
}

const union = (held, extra) => [...new Set([...(held ?? []), ...(extra ?? [])])];
const strings = list_ => ({ arrayValue: { values: list_.map(s => ({ stringValue: s })) } });
const writes = [];
for (const [id, p] of players) {
    const i = union(p.i, cast.get(id));
    const z = union(p.z, used.get(id));
    if (i.length === (p.i?.length ?? 0) && z.length === (p.z?.length ?? 0)) continue;
    const changed = Object.fromEntries(Object.entries({ i, z }).filter(([, list_]) => list_.length));
    writes.push({
        update: {
            name: `${root}/players/${id}`,
            fields: Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, strings(v)])),
        },
        updateMask: { fieldPaths: Object.keys(changed) },
    });
}
// Last, so a season is never flagged before its players are marked.
for (const [seasonId, season] of seasons) {
    if (season.m) continue;
    writes.push({
        update: { name: `${root}/seasons/${seasonId}`, fields: { m: { booleanValue: true } } },
        updateMask: { fieldPaths: ['m'] },
    });
}

console.log(`${writes.length} documents to change.${write ? '' : ' Nothing written; add --write.'}`);
if (write) {
    for (let n = 0; n < writes.length; n += 400) {
        await call(`${root}:commit`, { writes: writes.slice(n, n + 400) });
    }
    console.log('Done.');
}
