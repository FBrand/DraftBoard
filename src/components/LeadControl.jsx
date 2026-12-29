import React, { useEffect, useState } from 'react';
import { ConfirmDialog } from './Dialogs';
import Menu from './Menu';
import { draftLead, iAmLead, claimLead, releaseLead, leadPending, hasOwnDraft } from '../utils/roles';
import { canSignIn, myId } from '../utils/session';
import { isExpert } from '../utils/permissions';
import { followAdmins, followInvites, isAdminEmail, ownerRevokedLocally, voiceName } from '../utils/people';
import { AUTHOR_NAMES } from '../utils/records';
import useStoreChanges from '../hooks/useStoreChanges';
import { viewedSeason } from '../utils/seasons';
import { currentUser } from '../utils/auth';

/**
 * Who is running the official draft, and whether you are watching him.
 *
 * A broadcast has one draft board. Two experts picking into the same document
 * would overwrite each other mid-round, so exactly one holds the LEAD and his
 * picks are the ones that reach the database. Everybody else follows him — which
 * is the default, because a draft in progress is what the show is about — or
 * chooses to work on a draft of his own that never leaves his machine.
 *
 * The header says who is leading; what can be done about it is in the More
 * menu, above the items the panel passes in. Whoever is not leading follows,
 * signed in or not.
 */
export default function LeadControl({ seasonId, onChange, independent = false, onIndependent, items = [], draftComplete = false }) {
    const holder = seasonId ? draftLead(seasonId) : null;
    const mine = !!seasonId && iAmLead(seasonId);
    const me = myId();
    const canLead = !!me && isExpert();

    // Whether the holder still has his invite, which only an expert may read.
    const othersLead = canLead && !!holder && !mine;
    const [, setHeard] = useState(0);
    const [releasing, setReleasing] = useState(false);
    const [restarting, setRestarting] = useState(false);
    useStoreChanges([AUTHOR_NAMES]);
    useEffect(() => (othersLead ? followInvites(() => setHeard(n => n + 1)) : undefined), [othersLead]);
    useEffect(() => (othersLead ? followAdmins(() => setHeard(n => n + 1)) : undefined), [othersLead]);

    if (!seasonId) return <Menu items={items} />;

    const holderName = holder ? (voiceName(holder) ?? 'An expert') : null;
    const act = fn => () => { fn(seasonId, () => onChange?.()); onChange?.(); };
    const release = { label: 'Stop running official Draft', onClick: act(releaseLead), title: 'Your picks stay; whoever claims it next continues from there.' };
    const claim = { label: 'Run official Draft', onClick: act(claimLead), title: 'Your picks reach everybody; nobody else\'s do.' };

    const kept = hasOwnDraft(seasonId);
    const goAlone = [
        { label: 'Run private Draft', onClick: () => onIndependent(true),
            title: kept ? 'Back to your own draft, as you left it.' : 'Make your own picks from here. Nobody else sees them.' },
        kept && { label: 'Continue official Draft as private', onClick: () => setRestarting(true),
            title: 'Replace your own draft with the official one and carry on from there.' },
    ];

    let status, actions = [];
    // Not shown as done until the store says so: a claim can be refused.
    const asked = leadPending(seasonId);
    if (asked) {
        status = asked === 'claim' ? 'Claiming the lead…' : 'Releasing the lead…';
    } else if (independent) {
        status = 'Your own draft';
        // A season only theirs has no live draft to follow.
        actions = [!viewedSeason()?.madeHere && { label: 'Follow the official draft', onClick: () => onIndependent(false), title: 'Yours is kept as it is.' }];
    } else if (!canLead) {
        // Where nobody can ever lead, there is nothing to say about it.
        status = holder ? `Following ${holderName}` : canSignIn() && !draftComplete ? 'No official draft yet' : null;
        actions = goAlone;
    } else if (mine) {
        status = <strong>You are leading</strong>;
        actions = [release];
    } else if (othersLead && ownerRevokedLocally(holder)) {
        status = `${holderName} no longer has access`;
        actions = [{ label: 'Take the lead', onClick: () => {
            claimLead(seasonId, () => onChange?.(), { revoked: ownerRevokedLocally });
            onChange?.();
        } }, ...goAlone];
    } else if (holder) {
        // No "take the lead": a draft does not change hands under the man running it.
        status = <>Following <strong>{holderName}</strong></>;
        actions = [isAdminEmail(currentUser()?.email) && { label: 'Release their lead', onClick: () => setReleasing(true),
            title: 'For a lead who is away. Their picks stay where they are.' }, ...goAlone];
    } else {
        actions = [claim, ...goAlone];
    }

    return (
        <>
            {status && <span className={`lead-control${mine ? ' lead-mine' : ''}`}>{status}</span>}
            <Menu items={[...actions, ...items]} />
            {restarting && (
                <ConfirmDialog
                    title="Continue official Draft as private?"
                    message="Your earlier private picks are replaced by the official draft as it stands. This cannot be undone."
                    confirmLabel="Continue"
                    onCancel={() => setRestarting(false)}
                    onConfirm={() => { setRestarting(false); onIndependent(true, { fresh: true }); }}
                />
            )}
            {releasing && (
                <ConfirmDialog
                    title={`Release ${holderName}'s lead?`}
                    message="Their picks stay where they are, and the draft has no lead until somebody claims it. Do this only if they are away."
                    confirmLabel="Release their lead"
                    onCancel={() => setReleasing(false)}
                    onConfirm={() => {
                        setReleasing(false);
                        releaseLead(seasonId, () => onChange?.(), { asAdmin: true });
                        onChange?.();
                    }}
                />
            )}
        </>
    );
}
