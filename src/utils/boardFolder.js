/**
 * A season's folder of board files: one board per CSV file, named by the file.
 * `consensus` is the shared one. Takes the texts, so whoever reads them — the
 * setup script now, a CSV store later — decides where they come from.
 */
import { parseRankings } from './dataParser';

export function boardsFromFolder(files) {
    return Object.entries(files)
        .filter(([file]) => /\.csv$/i.test(file))
        .map(([file, text]) => {
            const stem = file.replace(/\.csv$/i, '');
            const slug = stem.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            const rows = (parseRankings(text) ?? []).filter(p => p?.name);
            return { file, slug, label: stem.charAt(0).toUpperCase() + stem.slice(1), shared: slug === 'consensus', rows };
        })
        .sort((a, b) => b.shared - a.shared || a.slug.localeCompare(b.slug));
}
