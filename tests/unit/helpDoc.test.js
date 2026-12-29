import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { helpTabs } from '../../src/utils/helpDoc';

const guide = readFileSync('public/USER_GUIDE.md', 'utf8');
const READERS = {
    noSignIn: { signIn: false, expert: false, admin: false },
    viewer: { signIn: true, expert: false, admin: false },
    expert: { signIn: true, expert: true, admin: false },
    admin: { signIn: true, expert: true, admin: true },
};
const all = reader => helpTabs(guide, reader).map(t => `${t.title}\n${t.body}`).join('\n');

/** The lines of every block of these kinds. */
const blocks = (...kinds) => [...guide.matchAll(/^:::(\S+)\n([\s\S]*?)^:::$/gm)]
    .filter(([, kind]) => kinds.includes(kind))
    .flatMap(([, , body]) => body.split('\n'))
    .filter(line => line.trim().length > 25);

describe('what of the guide a reader sees', () => {
    it.each([
        ['noSignIn', ['expert', 'admin', 'signin', 'shared']],
        ['viewer', ['expert', 'admin']],
        ['expert', ['admin', 'viewer', 'signin']],
        ['admin', ['viewer', 'signin']],
    ])('keeps from %s the %s blocks', (who, hidden) => {
        const lines = blocks(...hidden);
        expect(lines.length).toBeGreaterThan(0);
        const shown = all(READERS[who]);
        // A line can stand both in a block that is hidden and in one that is not.
        const elsewhere = blocks(...['viewer', 'signin', 'shared', 'expert', 'admin'].filter(k => !hidden.includes(k)));
        expect(lines.filter(l => shown.includes(l) && !elsewhere.includes(l))).toEqual([]);
    });

    it('has an Admin tab for admins only', () => {
        expect(helpTabs(guide, READERS.admin).map(t => t.id)).toContain('admin');
        for (const who of ['noSignIn', 'viewer', 'expert']) expect(helpTabs(guide, READERS[who]).map(t => t.id)).not.toContain('admin');
    });

    it('has a tab for each phase, whoever reads', () => {
        for (const reader of Object.values(READERS)) {
            expect(helpTabs(guide, reader).map(t => t.id)).toEqual(expect.arrayContaining(['basics', 'fa', 'scouting', 'draft', 'udfa', 'roster', 'work', 'reference']));
        }
    });

    it('shows no comment', () => {
        expect(all(READERS.admin)).not.toContain('<!--');
    });

    it('fails on a block that is never closed, rather than showing what follows to nobody', () => {
        expect(() => helpTabs('# A {#a}\n:::expert\ntext', READERS.viewer)).toThrow(/never closed/);
        expect(() => helpTabs('# A {#a}\n:::nobody\ntext\n:::', READERS.viewer)).toThrow(/not expected/);
    });

    it.each(Object.keys(READERS))('has a heading for every link %s can follow', (who) => {
        const tabs = helpTabs(guide, READERS[who]);
        const targets = new Set(tabs.flatMap(t => t.anchors));
        const links = tabs.flatMap(t => [...t.body.matchAll(/\]\(#([a-z0-9-]+)\)/g)].map(m => m[1]));
        expect(links.filter(id => id !== 'expert-help' && !targets.has(id))).toEqual([]);
    });
});

describe('what the guide tells somebody to press', () => {
    const src = readdirSync('src', { recursive: true }).filter(f => /\.jsx?$/.test(f))
        .map(f => readFileSync(`src/${f}`, 'utf8')).join('\n').replace(/\\'/g, '\'').replace(/&middot;/g, '·');
    // After "press", "choose" or "with", after a menu's arrow, and everything bold under "More menu".
    // "Update a file" is about GitHub's own buttons.
    const own = guide.replace(/^### Update a file\n[\s\S]*?(?=^#)/m, '');
    const named = [
        ...own.matchAll(/(?:[Pp]ress|[Cc]hoose|with) \*\*([^*]+)\*\*/g),
        ...own.matchAll(/\*\*((?:More|Manage|Scouting) → [^*]+)\*\*/g),
        ...[...own.matchAll(/^## More menu\n([\s\S]*?)(?=^#|^:::)/gm)].flatMap(m => [...m[1].matchAll(/\*\*([^*]+)\*\*/g)]),
    ].flatMap(m => m[1].split(' → ').filter(part => !['More', 'Manage', 'Scouting'].includes(part)));

    it('is there to be pressed', () => {
        expect(named.length).toBeGreaterThan(30);
        // A tag's button is its sign and its name.
        expect([...new Set(named)].filter(name => !src.includes(name.replace(/^[★❗🔎✚] /u, '')))).toEqual([]);
    });
});
