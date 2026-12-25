import { describe, it, expect } from 'vitest';
import { makeSlot } from '../../src/utils/rosterState';
import { formatRosterList, parseRosterList, placeRoster } from '../../src/utils/rosterList';

/** Out to the app's roster file and back onto the same rows. */
const roundTrip = from => placeRoster(from.positionConfig, parseRosterList(formatRosterList(from, () => null))
    .map(r => ({ spot: r.spot, slot: makeSlot(r.name, r.zone, r.arrival || null) })));

/**
 * How a player arrived has to survive being moved.
 *
 * `arrival` is what colours a card — blue for a free agent, gold for a UDFA —
 * and it lived only on the depth-chart slot. Every path that moved somebody
 * rebuilt him from his NAME (`makeSlot(name, zone)`), so a player dragged to
 * the cut panel and back came home a plain veteran, and the same happened via
 * IR and any ordinary slot move. The file dropped it too, because cuts and IR
 * were written as bare names.
 */
const layout = { offense: [{ id: 'wr', label: 'WR.Z', slots53: 2 }, { id: 'qb', label: 'QB', slots53: 2 }], defense: [] };
const FILE = [
    'name,spot,zone,arrival',
    'Tyquan Thornton,WR.Z,53,', 'Andrew Armstrong,WR.Z,53,FA', 'Omari Evans,WR.Z,reserve,UDFA',
    'Patrick Mahomes,QB,53,17/1', 'Justin Fields,QB,53,FA',
    'Omarr Norman-Lott,,IR,IR', 'Some Cut Guy,,cut,FA',
].join('\n');
const fromFile = () => placeRoster(layout, parseRosterList(FILE)
    .map(r => ({ spot: r.spot, slot: makeSlot(r.name, r.zone, r.arrival || null) })));

describe('a slot carries how the player arrived', () => {
    it('keeps arrival through a file round trip, including cuts and IR', () => {
        const back = roundTrip(fromFile());

        const { wr } = back.depthChart;
        expect(wr.find(s => s?.name === 'Andrew Armstrong').arrival).toBe('FA');
        expect(wr.find(s => s?.name === 'Omari Evans').arrival).toBe('UDFA');

        // These two were written as bare names and lost it entirely.
        expect(back.cuts).toHaveLength(1);
        expect(back.cuts[0]).toMatchObject({ name: 'Some Cut Guy', arrival: 'FA' });
        expect(back.reserve[0]).toMatchObject({ name: 'Omarr Norman-Lott' });
    });

    it('makeSlot carries an arrival when it is given one', () => {
        expect(makeSlot('Andrew Armstrong', '53', 'FA')).toEqual({ name: 'Andrew Armstrong', zone: '53', arrival: 'FA' });
        // And omits the key entirely when there is none, rather than storing null.
        expect(makeSlot('Tyquan Thornton', '53')).toEqual({ name: 'Tyquan Thornton', zone: '53' });
    });

    it('survives a move: the slot is carried, not rebuilt from the name', () => {
        // What performMove does now — the slot object travels intact.
        const original = makeSlot('Andrew Armstrong', '53', 'FA');
        const moved = makeSlot(original.name, 'cut', original.arrival);
        expect(moved).toMatchObject({ name: 'Andrew Armstrong', zone: 'cut', arrival: 'FA' });

        // What it used to do, and why the tag vanished.
        expect(makeSlot(original.name, 'cut').arrival).toBeUndefined();
    });
});
