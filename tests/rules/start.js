import { encode } from '../shared/emulator.mjs';

const HOST = process.env.EMULATOR_HOST ?? '127.0.0.1:8080';
const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

/** Empties a project and writes these documents, with rules off, in two requests. */
export async function startFrom(project, docs) {
    const base = `projects/${project}/databases/(default)/documents`;
    const ask = async (url, init) => {
        const res = await fetch(`http://${HOST}/${url}`, { headers: OWNER, ...init });
        if (!res.ok) throw new Error(`${url} failed (HTTP ${res.status}): ${(await res.text()).slice(0, 200)}`);
    };
    await ask(`emulator/v1/${base}`, { method: 'DELETE' });
    await ask(`v1/${base}:commit`, {
        method: 'POST',
        body: JSON.stringify({
            writes: Object.entries(docs).map(([path, fields]) => ({ update: { name: `${base}/${path}`, fields: encode(fields) } })),
        }),
    });
}

/** One client per identity for the whole file: opening one costs more than most tests do. */
export function oneEach(make) {
    const made = new Map();
    return (...who) => {
        const key = JSON.stringify(who);
        if (!made.has(key)) made.set(key, make(...who));
        return made.get(key);
    };
}
