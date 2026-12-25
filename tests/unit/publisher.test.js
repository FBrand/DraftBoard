import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setPublisher } from '../../src/data/publisher';
import { createPlayer, setFacts, setFactsMany } from '../../src/utils/playerRegistry';
import { repository } from '../../src/data/repository';

const heard = [];

beforeEach(() => {
    globalThis.resetStorage();
    repository.invalidate();
    heard.length = 0;
    setPublisher({ publish: pick => heard.push(pick) });
});
afterEach(() => setPublisher(null));

describe('the publisher', () => {
    it('receives each pick, and its being taken back', () => {
        const id = createPlayer({ name: 'Jeremiyah Love', position: 'RB', draftYear: 2026 });
        setFacts(id, { draftPick: 3, team: 'ARI' });
        setFacts(id, { team: 'KC' });
        setFactsMany([{ id, patch: { draftPick: null } }]);

        expect(heard.map(p => [p.playerId, p.draftPick, p.team])).toEqual([[id, 3, 'ARI'], [id, null, 'KC']]);
    });
});
