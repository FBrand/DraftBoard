import { describe, it, expect, afterEach } from 'vitest';
import { setCurrentUser, isSignedIn, isExpert, canEdit, editRefusal } from '../../src/utils/permissions';
import { asExpert } from '../support/asExpert';

/**
 * A viewer is signed in, and owns nothing.
 *
 * Anonymous sign-in gives every viewer a uid so his play-along has an identity
 * of its own. It grants no write access — the rules refuse an anonymous
 * provider — but it does make `isSignedIn()` true, and that is the trap: the
 * ownership check used to read "signed in and not the owner" as "not yours".
 * Every board carries an ownerId, so wiring anonymous sign-in up turned every
 * expert's board read-only for the very people it exists for, and took their
 * own play-along with it.
 */
const viewer = { id: 'anon-uid', name: 'Signed in', provider: 'anonymous', isAnonymous: true };
// isAllowed: true is load-bearing here, not decoration — isExpert() reads
// it rather than re-deriving "not anonymous" (see permissions.js's own
// comment on why), so a fixture missing it is indistinguishable from an
// unlisted Google account, not an expert.
const dan = { id: 'dan-uid', name: 'Dan', provider: 'google.com', isAnonymous: false, isAllowed: true };

afterEach(() => setCurrentUser(null));

describe('an anonymous viewer', () => {
    it('is signed in and is still not an expert', () => {
        setCurrentUser(viewer);
        expect(isSignedIn()).toBe(true);
        expect(isExpert()).toBe(false);
    });

    it('changes what they made, a copy included, and no board of an expert\x27s', () => {
        setCurrentUser(viewer);
        expect(canEdit({ ownerId: 'dan-uid', kind: 'placement' })).toBe(false);
        expect(canEdit({ ownerId: viewer.id, kind: 'placement', madeHere: true })).toBe(true);
    });

    it('may still write an evaluation', () => {
        setCurrentUser(viewer);
        expect(canEdit({ ownerId: 'dan-uid', kind: 'evaluation' })).toBe(true);
    });
});

describe('an expert', () => {
    asExpert();

    it('is an expert', () => {
        setCurrentUser(dan);
        expect(isExpert()).toBe(true);
    });

    it('edits his own board', () => {
        setCurrentUser(dan);
        expect(canEdit({ ownerId: 'dan-uid', kind: 'placement' })).toBe(true);
    });

    it('is told whose board it is when it is not his', () => {
        setCurrentUser(dan);
        const refusal = editRefusal({ ownerId: 'ryan-uid', kind: 'placement' });
        expect(refusal?.reason).toBe('not-yours');
    });
});

describe('nobody signed in', () => {
    it('is a visitor like any other', () => {
        setCurrentUser(null);
        expect(isSignedIn()).toBe(false);
        expect(isExpert()).toBe(false);
        expect(canEdit({ ownerId: 'dan-uid', kind: 'placement' })).toBe(false);
        expect(canEdit({ kind: 'placement', madeHere: true })).toBe(true);
    });
});
