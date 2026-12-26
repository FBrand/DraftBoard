import { more } from './header';

/** Without a sign-in nobody leads, so drafting takes "Draft on your own". Press it on the Draft tab. */
export const draftAlone = page => more(page, 'Draft on your own');

/** The picks of the draft somebody works on alone. They are not written to the players. */
export const ownPicks = (page, season = 's_2026') => page.evaluate(
    key => (JSON.parse(localStorage.getItem(key) ?? '{}').draftedPlayers ?? []).filter(p => p.drafted),
    `own_draft_${season}`,
);
