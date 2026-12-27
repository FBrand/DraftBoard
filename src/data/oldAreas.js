/**
 * Areas were once named after a backend (`mine:firebase`, `queue:layered(csv)`).
 * Their records move to `mine` and `queue`. At every start: a tab still open on
 * such a version goes on writing to the old ones.
 */
export function takeOldAreas(device) {
    const newest = new Map();
    const gone = [];
    device.records().forEach(({ key, doc }) => {
        const to = /^(mine|queue):/.exec(key[0])?.[1];
        if (!to) return;
        const v = device.version(...key);
        gone.push({ key, gone: true, ifV: v });
        const next = [to, key[1], key[2]];
        const at = JSON.stringify(next);
        if (v > (newest.get(at)?.v ?? device.version(...next) ?? 0)) newest.set(at, { v, key: next, doc });
    });
    device.write([...[...newest.values()].map(({ key, doc }) => ({ key, doc })), ...gone]);
}
