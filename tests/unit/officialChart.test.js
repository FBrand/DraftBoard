import { describe, it, expect, beforeEach, vi } from 'vitest';
import { seedApp } from './seedForTests';
import { asExpert } from '../support/asExpert';
import { repository } from '../../src/data/repository';
import { currentSeason } from '../../src/utils/seasons';
import { openDepthCharts } from '../../src/data/depthChartStore';
import {
    saveState, loadState, loadOfficial, publishOfficial, adoptOfficial,
    fillFromOfficial, officialStamp, isOwn, makeSlot, countDisplaced,
} from '../../src/utils/rosterState';
import { openRegistry } from '../../src/utils/playerRegistry';
import { playerFields } from '../../src/data/fieldNames';
import { setSessionTeam } from '../../src/utils/appSettings';
import { adoptQuestion } from '../../src/utils/officialVersion';

/**
 * Publishing and adopting, which are the only two ways a personal roster and
 * the official one meet.
 *
 * Nothing merges on its own: one analyst having a player where official has
 * somebody else is a disagreement, not a conflict, and a rule that picks a
 * winner has the app asserting an opinion nobody holds. So there are two
 * deliberate acts, and the important one is adopting — because the obvious
 * implementation of it, replacing the chart outright, loses every player the
 * analyst had who official does not, silently and with no way to see who.
 */
const named = (name) => makeSlot(name);

const chartOf = (qbs, rbs = []) => ({
    positionConfig: {
        offense: [{ id: 'QB', label: 'QB', slots53: qbs.length }, { id: 'RB', label: 'RB', slots53: Math.max(1, rbs.length) }],
        defense: [],
    },
    depthChart: { QB: qbs.map(named), RB: rbs.map(named) },
    reserve: [],
    cuts: [],
});
const namesIn = (state, row) => (state.depthChart[row] ?? []).map(s => s?.name ?? null);
const cutNames = (state) => (state.cuts ?? []).map(s => s?.name ?? s);

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await seedApp();
    await openDepthCharts(currentSeason()?.id);
});

// Publishing is for whoever holds the role.
asExpert({ maintains: ['rosterState'] });

describe('publishing a roster as official', () => {
    it('records who did it and when, because it overwrites somebody else’s', () => {
        saveState(chartOf(['Mahomes']));
        expect(publishOfficial()).toBe(true);

        const stamp = officialStamp();
        expect(stamp?.by).toBeTruthy();
        expect(Date.parse(stamp.at)).not.toBeNaN();
    });

    it('does not become my chart, and does not stop being mine', () => {
        saveState(chartOf(['Mahomes']));
        publishOfficial();

        expect(namesIn(loadOfficial(), 'QB')).toEqual(['Mahomes']);
        expect(isOwn()).toBe(true);
    });
});

describe('adopting the official roster', () => {
    it('moves everybody it would have lost to the cut panel', () => {
        // Official has Mahomes at QB. I have Fields, and Pacheco at RB, neither
        // of whom official carries. A plain replacement loses both without
        // saying so — that is the failure this exists to prevent.
        saveState(chartOf(['Mahomes']));
        publishOfficial();
        saveState(chartOf(['Fields'], ['Pacheco']));

        const result = adoptOfficial();
        expect(result.displaced).toBe(2);

        const mine = loadState();
        expect(namesIn(mine, 'QB')).toEqual(['Mahomes']);
        expect(cutNames(mine)).toEqual(expect.arrayContaining(['Fields', 'Pacheco']));
    });

    it('cuts nobody who is in official as well', () => {
        saveState(chartOf(['Mahomes']));
        publishOfficial();
        saveState(chartOf(['Mahomes']));

        expect(adoptOfficial().displaced).toBe(0);
        expect(cutNames(loadState())).toEqual([]);
    });

    it('keeps my injured players on injured reserve, listed or not', () => {
        saveState(chartOf(['Mahomes'], ['Pacheco']));
        publishOfficial();
        saveState({ ...chartOf(['Fields']), reserve: [named('Mahomes'), named('Rice')] });

        expect(countDisplaced()).toBe(1);
        adoptOfficial();

        const mine = loadState();
        expect(mine.reserve.map(s => s.name)).toEqual(['Mahomes', 'Rice']);
        expect(namesIn(mine, 'QB')).toEqual([null]);
        expect(namesIn(mine, 'RB')).toEqual(['Pacheco']);
        expect(cutNames(mine)).toEqual(['Fields']);
    });

    it('is nothing to do when nobody has published', () => {
        saveState(chartOf(['Fields']));
        expect(adoptOfficial()).toBeNull();
        expect(namesIn(loadState(), 'QB')).toEqual(['Fields']);
    });
});

describe('filling the gaps from official', () => {
    it('fills what I left empty and keeps what I placed', () => {
        saveState(chartOf(['Mahomes', 'Fields']));
        publishOfficial();
        // Mine: Wentz first, nothing second.
        saveState({ ...chartOf(['Wentz']), depthChart: { QB: [named('Wentz'), null], RB: [] } });

        expect(fillFromOfficial().filled).toBe(1);

        const mine = loadState();
        expect(namesIn(mine, 'QB')).toEqual(['Wentz', 'Mahomes']);
    });

    it('brings in the leftmost player I do not have, never one twice', () => {
        saveState(chartOf(['Mahomes', 'Fields', 'Wentz']));
        publishOfficial();
        // Mahomes is mine already, further down, and RB is where Fields went.
        saveState({ ...chartOf(['a', 'b', 'c'], ['Fields']), depthChart: { QB: [null, 'Mahomes', null].map(n => n && named(n)), RB: [named('Fields')] } });

        expect(fillFromOfficial().filled).toBe(1);
        expect(namesIn(loadState(), 'QB')).toEqual(['Wentz', 'Mahomes', null]);
    });

    it('takes nobody away, so running it twice changes nothing the second time', () => {
        saveState(chartOf(['Mahomes']));
        publishOfficial();
        saveState({ ...chartOf(['Wentz']), depthChart: { QB: [named('Wentz')], RB: [] } });

        fillFromOfficial();
        const once = namesIn(loadState(), 'QB');
        expect(fillFromOfficial().filled).toBe(0);
        expect(namesIn(loadState(), 'QB')).toEqual(once);
    });
});

/**
 * The zones the first two versions of this did not look at.
 *
 * `playersNotIn` compared a field that does not exist (caught), then scanned only
 * the depth chart (not caught). Adopting official replaces the whole state, so a
 * player on the adopter's INJURED RESERVE whom official does not carry was
 * neither kept nor cut — gone, with the confirmation dialog stating a number
 * lower than the real loss.
 *
 * The suite that caught the first bug compared depth-chart slots and never built
 * a reserve, which is why the second survived it. These build one.
 */
describe('adopting official, with players outside the depth chart', () => {
    const withReserve = (qbs, reserve, cuts = []) => ({
        positionConfig: { offense: [{ id: 'QB', label: 'QB', slots53: Math.max(1, qbs.length) }], defense: [] },
        depthChart: { QB: qbs.map(n => makeSlot(n)) },
        reserve: reserve.map(n => makeSlot(n)),
        cuts: cuts.map(n => makeSlot(n)),
    });
    const allNames = (state) => [
        ...(state.depthChart.QB ?? []).map(s => s?.name),
        ...(state.reserve ?? []).map(s => s?.name),
        ...(state.cuts ?? []).map(s => s?.name),
    ].filter(Boolean);

    it('keeps a player who was on my injured reserve', () => {
        saveState(withReserve(['Mahomes'], []));
        publishOfficial();
        saveState(withReserve(['Mahomes'], ['Hurt Guy']));

        expect(adoptOfficial().displaced).toBe(0);
        expect(loadState().reserve.map(sl => sl.name)).toEqual(['Hurt Guy']);
    });

    it('keeps a player I had already cut', () => {
        saveState(withReserve(['Mahomes'], []));
        publishOfficial();
        saveState(withReserve(['Mahomes'], [], ['Already Cut']));

        adoptOfficial();
        expect(allNames(loadState())).toContain('Already Cut');
    });

    it('counts him before it moves him, so the dialog does not understate', () => {
        saveState(withReserve(['Mahomes'], []));
        publishOfficial();
        saveState(withReserve(['Mahomes'], ['Hurt Guy'], ['Already Cut']));

        // The number the confirmation shows has to be the number that moves.
        const predicted = countDisplaced();
        const actual = adoptOfficial().displaced;
        expect(predicted).toBe(actual);
        expect(predicted).toBe(1);   // the injured man stays put
    });

    it('does not cut somebody official has on ITS reserve', () => {
        // He is not displaced: official carries him, just not on the 53.
        saveState(withReserve(['Mahomes'], ['Shared Injury']));
        publishOfficial();
        saveState(withReserve(['Mahomes'], ['Shared Injury']));

        expect(adoptOfficial().displaced).toBe(0);
    });
});

describe('the question before taking the official chart', () => {
    it('says that whoever it does not carry goes to the cut panel, and that nobody is deleted', () => {
        expect(adoptQuestion('roster', 2)).toBe('Your roster is replaced by the official one. 2 players you have who the official roster does not carry move to the cut panel — nobody is deleted.');
        expect(adoptQuestion('roster', 1)).toContain('1 player you have');
        expect(adoptQuestion('free agency', 0)).toBe('Your free agency is replaced by the official one. Nobody you have is lost.');
    });
});

describe('the club of who is on the official roster', () => {
    const club = id => { const p = playerFields.fat(repository.get('players', id)); return [p.team ?? null, p.previousTeam ?? null]; };
    const slot = (id, zone = '53') => makeSlot(id, zone, null, id);
    const chart = () => ({
        ...chartOf(['x']),
        depthChart: { QB: [slot('p_moves')], RB: [slot('p_stays'), slot('p_squad', 'ps')] },
        reserve: [slot('p_hurt', 'ir')],
        cuts: [slot('p_cut', 'cut')],
    });

    beforeEach(async () => {
        await openRegistry();
        for (const [id, team] of [['p_moves', 'LV'], ['p_stays', 'BUF'], ['p_squad', null], ['p_hurt', 'NYJ'], ['p_cut', 'NYJ']]) {
            await repository.set('players', id, playerFields.lean({ name: id, position: 'QB', team }));
        }
        setSessionTeam('BUF');
    });

    it('is not written by working on one\x27s own chart', () => {
        saveState(chart());
        expect(club('p_moves')).toEqual(['LV', null]);
    });

    it('is the maintainer\x27s team once they publish, and the club they had is the previous one', () => {
        saveState(chart());
        expect(publishOfficial()).toBe(true);

        expect(club('p_moves')).toEqual(['BUF', 'LV']);
        expect(club('p_hurt')).toEqual(['BUF', 'NYJ']);
        expect(club('p_squad')).toEqual(['BUF', null]);
        expect(club('p_stays')).toEqual(['BUF', null]);
        expect(club('p_cut')).toEqual(['NYJ', null]);
    });

    it('is written in one go, and publishing again writes no player', () => {
        saveState(chart());
        const writes = vi.spyOn(repository, 'commit');
        const players = () => writes.mock.calls.filter(([path]) => path === 'players');
        publishOfficial();
        publishOfficial();
        expect(players()).toHaveLength(1);
        writes.mockRestore();
    });

    it('is nobody\x27s to write without the role', async () => {
        await repository.remove('maintainers', `${currentSeason().id}_rosterState`);
        saveState(chart());

        expect(publishOfficial()).toBe(false);
        expect(club('p_moves')).toEqual(['LV', null]);
    });
});
