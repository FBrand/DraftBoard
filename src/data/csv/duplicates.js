/**
 * Players the rules kept apart who look like one. Built when the list of data
 * problems is opened, not at every start: scoring is slow and merging is not
 * based on it.
 */
import { match } from '../../utils/matchPlayer';
import { getLevenshteinDistance, nameKey, normalizeString, plainName } from '../../utils/nameMatcher';
import { playerFields } from '../fieldNames';

const schoolsAgree = (a, b) => {
    const [x, y] = [normalizeString(a), normalizeString(b)];
    return !x || !y || x.includes(y) || y.includes(x);
};

/** A nickname apart, or one letter apart at one school. More than that is two people. */
const oneMan = (a, b) => nameKey(a.name) === nameKey(b.name)
    || (!!a.school && !!b.school && getLevenshteinDistance(nameKey(a.name), nameKey(b.name), 1) <= 1);

/**
 * @param {{collections: object, seen: Map<string, {file, line}>}} built
 * @returns {Array<{file, line, text}>}
 */
export function likelyDuplicates({ collections, seen }) {
    const players = Object.entries(collections.players ?? {})
        .map(([id, doc]) => ({ ...playerFields.fat(doc), id }));

    // Compared only with those who share a last name or a first name.
    const buckets = new Map();
    const keys = (p) => {
        const words = plainName(p.name).split(' ');
        return [`last ${words[words.length - 1]}`, `first ${words[0]}`];
    };
    players.forEach(p => keys(p).forEach((k) => {
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(p);
    }));

    const out = [];
    const told = new Set();
    for (const player of players) {
        const others = [...new Set(keys(player).flatMap(k => buckets.get(k)))].filter(p => p !== player);
        if (!others.length) continue;
        const { name, position, school, draftYear } = player;
        for (const { player: other } of match({ name, position, school, draftYear }, { players: others }).matches) {
            const pair = [player.id, other.id].sort().join(' ');
            if (told.has(pair) || !schoolsAgree(school, other.school) || !oneMan(player, other)) continue;
            told.add(pair);
            const where = seen.get(other.id);
            const also = seen.get(player.id);
            const say = p => [p.name, p.position, p.school].filter(Boolean).join(', ');
            out.push({
                file: where.file,
                line: where.line,
                text: `${say(other)} may be ${say(player)} (${also.file}, line ${also.line}). If so, give both rows the same id, or the same name and school.`,
            });
        }
    }
    return out;
}
