/**
 * The user: "There is one point and one point only that can write an object."
 * Every kind of record has one module that writes it; everything else calls it.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';

const files = readdirSync('src', { recursive: true })
    .filter(f => /\.jsx?$/.test(f))
    .map(f => [`src/${f}`, readFileSync(`src/${f}`, 'utf8')]);

/** The files that match, other than those allowed to. */
const others = (pattern, allowed) => files
    .filter(([file, text]) => pattern.test(text) && !allowed.includes(file))
    .map(([file]) => file);

const WRITE = '(set|update|remove|commit|commitMany|clear)';

/** A write that names this kind: straight into the store, or as an item of a batch. */
const naming = kind => new RegExp(`repository\\.${WRITE}\\(\\s*(${kind})\\b|collection:\\s*(${kind})\\b`);

const OWNERS = [
    'src/utils/records.js', 'src/utils/playerRegistry.js', 'src/data/setupStore.js', 'src/utils/evaluations.js',
    'src/data/boardEntries.js', 'src/data/depthChartStore.js', 'src/data/docSet.js', 'src/data/holding.js',
    'src/data/stageStore.js', 'src/data/prospectStore.js', 'src/data/ownDraft.js',
];

describe('one writing point per record', () => {
    it('writes the store from the owners only', () => {
        expect(others(new RegExp(`repository\\.${WRITE}\\(`), OWNERS)).toEqual([]);
    });

    it.each([
        ['seasons, boards, people and settings',
            "BOARDS_COLLECTION|BOARDS|SEASONS|SETTINGS|AUTHORS|AUTHOR_NAMES|EMAIL2AUTHOR|ADMINS", 'src/utils/records.js'],
        ['who is in a season', 'membersPath\\(', 'src/utils/records.js'],
        ['players', "PLAYERS|'players'", 'src/utils/playerRegistry.js'],
        ['season setup', 'setupPath\\(|listPath\\(', 'src/data/setupStore.js'],
        ['entries', 'entriesPath\\(', 'src/data/boardEntries.js'],
        ['roles and the draft state', 'DRAFT_STATE|MAINTAINERS', 'src/data/holding.js'],
    ])('writes %s in one module', (_, kind, owner) => {
        expect(others(naming(kind), [owner])).toEqual([]);
    });

    it('writes what must not wait from records only', () => {
        expect(others(/repository\.commitNow\(/, ['src/utils/records.js'])).toEqual([]);
    });

    it('writes Firestore from its adapter only', () => {
        const writes = /\b(setDoc|updateDoc|deleteDoc|addDoc|writeBatch|runTransaction)\b/;
        expect(files.filter(([, text]) => text.includes('firebase/firestore') && writes.test(text)).map(([file]) => file))
            .toEqual(['src/data/firebaseAdapter.js']);
    });

    it('writes the browser database from its owners only', () => {
        expect(others(/\bdevice\.(write|put|remove)\(/, [
            'src/data/repository.js', 'src/data/savedQueue.js', 'src/data/layeredAdapter.js', 'src/data/ownDraft.js', 'src/data/restored.js',
        ])).toEqual([]);
    });
});
