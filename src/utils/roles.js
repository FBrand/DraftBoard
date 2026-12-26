/** The draft lead and the maintainers, as the screens use them. */
import { draftLead, iAmLead, claimLead, releaseLead, leadPending } from '../data/draftStore';
import { MAINTAINERS, roleId, holderOf, iHold, maintains, pendingOn, claim, release, followMaintainers } from '../data/holding';
import { readOwnDraft } from '../data/ownDraft';
import { isShared } from './session';

export { draftLead, iAmLead, claimLead, releaseLead, leadPending, followMaintainers, MAINTAINERS };

export const mayPublish = maintains;

export const hasOwnDraft = seasonId => !!readOwnDraft(seasonId);

export function maintainerOf(seasonId, key) {
    const id = roleId(seasonId, key);
    return {
        holder: holderOf(MAINTAINERS, id),
        mine: iHold(MAINTAINERS, id),
        pending: pendingOn(MAINTAINERS, id),
        claim: (onSettled, opts) => claim(MAINTAINERS, id, onSettled, opts),
        release: (onSettled, opts) => release(MAINTAINERS, id, onSettled, opts),
    };
}

/** Who was picked where in the show's draft is the lead drafter's to say (firestore.rules). */
export const pickIsLeads = (record, show) =>
    isShared() && !!show && record?.draftYear === show.year && !iAmLead(show.id);
