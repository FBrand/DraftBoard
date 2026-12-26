import { describe, it, expect, vi } from 'vitest';
import { createCsvAdapter } from '../../src/data/csv/adapter';
import { LISTINGS } from '../../src/data/csv/list';
import { fromLegacyAdapter } from '../../src/data/contract';

const ADDRESS = 'https://example.org/data';
const board = 'id,name,position,school,round,tier\n,Al Ray,QB,X,1,1\n';
const files = { 'index.txt': '# boards\n2026/boards/consensus.csv\n2027/boards/dan.csv\n../secret.csv\nhttps://elsewhere.org/x.csv\n',
    '2026/boards/consensus.csv': board, '2027/boards/dan.csv': board.replace('Al Ray', 'Bo Day') };
const body = content => ({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array(Buffer.from(content)).buffer });
const serve = (held = files) => vi.fn(async (url) => {
    const path = decodeURIComponent(url.replace(`${ADDRESS}/`, ''));
    return held[path] !== undefined ? body(held[path]) : { ok: false, status: 404 };
});
const make = (get = serve()) => createCsvAdapter({ address: ADDRESS, identity: () => 'v_1', fetch: get });

describe('the CSV backend', () => {
    it('satisfies the storage contract', () => {
        expect(fromLegacyAdapter(make()).capabilities).toMatchObject({ push: true, shared: true, sync: false });
    });

    it('reads the listed files once, and nothing outside the folder', async () => {
        const get = serve();
        const adapter = make(get);
        expect(Object.keys(await adapter.load('seasons')).sort()).toEqual(['s_2026', 's_2027']);
        await adapter.load('players');
        expect(get.mock.calls.map(c => c[0]).sort()).toEqual([
            `${ADDRESS}/2026/boards/consensus.csv`, `${ADDRESS}/2027/boards/dan.csv`, `${ADDRESS}/index.txt`,
        ]);
    });

    it('narrows the players to a season', async () => {
        const adapter = make();
        adapter.scope('players', 'z', 's_2027');
        expect(Object.values(await adapter.load('players')).map(p => p.n)).toEqual(['Bo Day']);
        adapter.scope('players', null);
        expect(Object.keys(await adapter.load('players'))).toHaveLength(2);
    });

    it('answers a watch once and refuses writes', async () => {
        const adapter = make();
        const seen = await new Promise(resolve => adapter.watch('seasons', resolve));
        expect(Object.keys(seen)).toHaveLength(2);
        await expect(adapter.commit('seasons', [])).rejects.toThrow(/cannot be written/);
        expect(adapter.isExpert()).toBe(false);
    });

    it('reports a listed file that is not there and keeps the rest', async () => {
        const adapter = make(serve({ ...files, '2027/boards/dan.csv': undefined, 'index.txt': '2026/boards/consensus.csv\n2027/boards/gone.csv\n' }));
        expect(Object.keys(await adapter.load('players'))).toHaveLength(1);
        expect(await adapter.report.list()).toEqual([
            { file: '2027/boards/gone.csv', line: null, text: 'Could not be read (HTTP 404).', missed: false },
        ]);
    });

    it('lists players who look like one, when asked', async () => {
        const two = 'id,name,position,school,round,tier\n,Kevin Lee,WR,Miami,1,1\n,Kevin Lea,WR,Miami (FL),1,2\n,Al Ray,QB,X,1,3\n,Al Ray,QB,Y,1,4\n';
        const adapter = make(serve({ 'index.txt': '2026/boards/consensus.csv\n', '2026/boards/consensus.csv': two }));
        const list = await adapter.report.list();
        expect(list).toHaveLength(1);
        expect(list[0].text).toMatch(/Kevin Lea, WR, Miami \(FL\) may be Kevin Lee|Kevin Lee, WR, Miami may be Kevin Lea/);
        expect(await adapter.report.failure()).toBeNull();
    });

    it('asks twice for a file that did not arrive, then says so to whoever is looking', async () => {
        const get = serve();
        const flaky = vi.fn(async url => (url.endsWith('dan.csv') ? { ok: false, status: 503 } : get(url)));
        const adapter = make(flaky);
        expect(await adapter.report.failure()).toBe('Some data could not be read (2027/boards/dan.csv). Reload to try again.');
        expect(flaky.mock.calls.filter(c => c[0].endsWith('dan.csv'))).toHaveLength(2);
    });

    it('keeps a listed file that is not there for the list', async () => {
        const adapter = make(serve({ ...files, '2027/boards/dan.csv': undefined }));
        expect(await adapter.report.failure()).toBeNull();
        expect(await adapter.report.list()).toHaveLength(1);
    });

    it('reads a file a German Excel saved as plain CSV', async () => {
        const latin = Buffer.from('name,position,school,round\nJos\u00e9 M\u00fcller,QB,X,1\n', 'latin1');
        const adapter = make(serve({ 'index.txt': '2026/boards/dan.csv', '2026/boards/dan.csv': latin }));
        expect(Object.values(await adapter.load('players')).map(p => p.n)).toEqual(['Jos\u00e9 M\u00fcller']);
    });

    it('says so once when the list cannot be read', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const adapter = make(serve({}));
        expect(await adapter.load('players')).toEqual({});
        expect(await adapter.report.failure()).toContain(ADDRESS);
        expect(await adapter.report.list()).toEqual([
            expect.objectContaining({ fatal: true, text: expect.stringContaining(ADDRESS) }),
        ]);
    });
});

describe('the host\x27s own listing', () => {
    const tree = { tree: [{ type: 'blob', path: 'data/2026/boards/dan.csv' }, { type: 'blob', path: 'README.md' }, { type: 'tree', path: 'data' }] };
    const api = vi.fn(async () => body(JSON.stringify(tree)));

    it('takes the folder\x27s files from the tree and reads them from raw', async () => {
        expect(await LISTINGS.github(api, 'me/repo/main/data')).toEqual([
            { path: '2026/boards/dan.csv', url: 'https://raw.githubusercontent.com/me/repo/main/data/2026/boards/dan.csv' },
        ]);
        expect(api.mock.calls[0][0]).toBe('https://api.github.com/repos/me/repo/git/trees/main?recursive=1');
    });

    it('uses the list it saw last when refused, and fails without one', async () => {
        await LISTINGS.github(api, 'me/repo/main/data');
        const refused = async () => ({ ok: false, status: 403 });
        expect(await LISTINGS.github(refused, 'me/repo/main/data')).toHaveLength(1);
        await expect(LISTINGS.github(refused, 'me/other/main')).rejects.toThrow('HTTP 403');
    });
});
