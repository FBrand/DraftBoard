import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { seedApp } from './seedForTests';
import { asExpert } from '../support/asExpert';
import { repository } from '../../src/data/repository';
import { currentSeason } from '../../src/utils/seasons';
import { OFFICIAL, hasChart, openDepthCharts, readChart, writeChart } from '../../src/data/depthChartStore';
import { MAINTAINERS, holderOf } from '../../src/data/holding';
import { startSeason } from '../../src/utils/seasonChange';
import { createOfficialBoards } from '../../src/utils/officialBoards';
import { makeSlot } from '../../src/utils/rosterState';

const chartOf = (...qbs) => ({
    positionConfig: { offense: [{ id: 'QB', label: 'QB', slots53: 2 }], defense: [] },
    depthChart: { QB: qbs.map(makeSlot), K: [makeSlot('Kicker')] },
    reserve: [makeSlot('Hurt')],
    cuts: [makeSlot('Cut')],
});
const official = (stage, season) => readChart(stage, season, OFFICIAL);
const names = slots => (slots ?? []).filter(Boolean).map(s => s.name);
const holder = (season, stage) => holderOf(MAINTAINERS, `${season}_${stage}`);

let from, year, real;

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await seedApp();
    from = currentSeason().id;
    year = currentSeason().year + 1;
    real = { ...repository.adapter };
    await openDepthCharts(from);
});
afterEach(() => { Object.assign(repository.adapter, real); });

asExpert();

describe('a season an expert creates', () => {
    it('gets free agency as the official roster left it, and that roster empty', async () => {
        writeChart('rosterState', from, chartOf('Starter', 'Backup'), OFFICIAL);
        const { id } = await startSeason(year);

        const fa = official('fa_state_v1', id);
        expect(names(fa.depthChart.QB)).toEqual(['Starter', 'Backup']);
        expect([names(fa.reserve), names(fa.cuts)]).toEqual([['Hurt'], ['Cut']]);
        const roster = official('rosterState', id);
        expect(roster.positionConfig.offense.map(r => r.label)).toEqual(['QB']);
        expect(Object.values(roster.depthChart).flatMap(names).concat(names(roster.reserve), names(roster.cuts))).toEqual([]);
        expect([holder(id, 'fa_state_v1'), holder(id, 'rosterState')]).toEqual([null, null]);
    });

    it('gets neither without an official roster in the season left', async () => {
        const { id } = await startSeason(year);
        expect([hasChart('fa_state_v1', id, OFFICIAL), hasChart('rosterState', id, OFFICIAL)]).toEqual([false, false]);
    });

    it('leaves a board that is there, or held, and still creates the other', async () => {
        writeChart('rosterState', from, chartOf('Starter'), OFFICIAL);
        const id = `s_${year}`;
        await repository.ready(MAINTAINERS);
        await repository.set(MAINTAINERS, `${id}_rosterState`, { o: 'somebody' });
        await createOfficialBoards(id, from);

        expect(hasChart('fa_state_v1', id, OFFICIAL)).toBe(true);
        expect(hasChart('rosterState', id, OFFICIAL)).toBe(false);

        writeChart('rosterState', from, chartOf('Newer'), OFFICIAL);
        await createOfficialBoards(id, from);
        expect(names(official('fa_state_v1', id).depthChart.QB), 'a second creator writes nothing').toEqual(['Starter']);
    });

    it('lets go of a role only after the last write has landed', async () => {
        writeChart('rosterState', from, chartOf('Starter'), OFFICIAL);
        const log = [];
        repository.adapter.commit = async (path, changes, opts) => {
            const released = path === MAINTAINERS && changes[0].doc?.o === null;
            log.push(released ? 'release' : 'sent');
            await new Promise(done => setTimeout(done, path.includes('charts') ? 40 : 0));
            await real.commit(path, changes, opts);
            if (path.includes('charts')) log.push('landed');
        };
        repository.adapter.set = async (path, ...rest) => {
            await new Promise(done => setTimeout(done, path.includes('charts') ? 80 : 0));
            await real.set(path, ...rest);
            if (path.includes('charts')) log.push('landed');
        };
        await createOfficialBoards(`s_${year}`, from);

        // Free agency has its rows, reserve and cuts to land before its release.
        expect(log.slice(0, log.indexOf('release')).filter(x => x === 'landed')).toHaveLength(3);
    });
});

describe('a season a viewer starts', () => {
    it('gets no official boards', async () => {
        writeChart('rosterState', from, chartOf('Starter'), OFFICIAL);
        repository.adapter.isExpert = () => false;
        const { id } = await startSeason(year);
        repository.adapter.isExpert = () => true;
        expect([hasChart('fa_state_v1', id, OFFICIAL), hasChart('rosterState', id, OFFICIAL)]).toEqual([false, false]);
    });
});
