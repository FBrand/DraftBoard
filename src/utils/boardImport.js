/** A board file as the rows Add Players reviews, keeping the file's order within each tier. */
import { parseRankings } from './dataParser';
import { spaceEvenly } from './boardRanking';

const text = v => (v == null ? '' : String(v));
const remarksOf = (row, kind) => (row.remarks ?? []).filter(r => r.kind === kind).map(r => r.text);

export function rowsFromBoardFile(csv) {
    const inTier = new Map();
    return parseRankings(csv).filter(p => p?.name).map(p => {
        const tier = `${p.round}.${p.tier}`;
        const nth = inTier.get(tier) ?? 0;
        inTier.set(tier, nth + 1);
        return {
            id: p.id ?? null, name: p.name, position: p.position ?? '', school: p.school ?? '',
            tag: p.tag ?? (p.isFavorite ? 'like' : null),
            round: text(p.round), tier: text(p.tier), rank: '',
            withinGroup: p.round == null ? null : spaceEvenly(nth),
            matrixTotal: text(p.athleticMatrixTotal), matrixPosition: text(p.athleticMatrixPosition),
            strengths: remarksOf(p, 'strength'), weaknesses: remarksOf(p, 'weakness'), notes: remarksOf(p, 'note'),
        };
    });
}
