import { describe, it, expect, afterEach } from 'vitest';
import { repository } from '../../src/data/repository';
import { draftUnread } from '../../src/data/draftStore';

afterEach(() => { repository.adapter.readFailed = undefined; });
const failing = (...paths) => { repository.adapter.readFailed = path => paths.includes(path); };

describe('a draft short of what is stored', () => {
    it('is not one whose chart or board could not be read', () => {
        failing('seasons/s_1/charts/rosterState/scopes/me/rows', 'boards', 'boards/b/entries', 'authors/x/remarks');
        expect(draftUnread()).toBe(false);
    });

    it.each(['players', 'draft_state', 'seasons', 'settings'])('is one whose %s could not be read', (path) => {
        failing(path);
        expect(draftUnread()).toBe(true);
    });
});
