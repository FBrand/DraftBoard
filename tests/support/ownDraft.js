import { more } from './header';
import { inStore } from './kept';

/** Without a sign-in nobody leads, so drafting takes "Run private Draft". Press it on the Draft tab. */
export const draftAlone = page => more(page, 'Run private Draft');

/** The picks of the draft somebody works on alone. They are not written to the players. */
export const ownPicks = (page, season = 's_2026') => inStore(page, 
    key => (JSON.parse(localStorage.getItem(key) ?? '{}').draftedPlayers ?? []).filter(p => p.drafted),
    `own_draft_${season}`,
);
