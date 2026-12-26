import React, { useEffect, useState } from 'react';
import { ConfirmDialog } from './Dialogs';
import Menu from './Menu';
import { draftLead, iAmLead, claimLead, releaseLead, leadPending, hasOwnDraft } from '../utils/roles';
import { isShared, myId, isSharedBuild } from '../utils/session';
import { isExpert } from '../utils/permissions';
import { authorById, followAdmins, followInvites, isAdminEmail, ownerRevokedLocally } from '../utils/people';
import { viewedSeason } from '../utils/seasons';
import { currentUser } from '../utils/auth';

/**
 * Who is running the live draft, and whether you are watching him.
 *
 * A broadcast has one draft board. Two experts picking into the same document
 * would overwrite each other mid-round, so exactly one holds the LEAD and his
 * picks are the ones that reach the database. Everybody else follows him — which
 * is the default, because a draft in progress is what the show is about — or
 * chooses to work on a draft of his own that never leaves his machine.
 *
 * The header says who is leading; what can be done about it is in the More
 * menu, above the items the panel passes in. A local-only build has one person
 * and gets just the menu.
 */
export default function LeadControl({ seasonId, onChange, independent = false, onIndependent, items = [] }) {
    const holder = seasonId ? draftLead(seasonId) : null;
    const mine = !!seasonId && iAmLead(seasonId);
    const me = myId();
    const canLead = !!me && isExpert();

    // Whether the holder still has his invite, which only an expert may read.
    const othersLead = isShared() && canLead && !!holder && !mine;
    const [, setHeard] = useState(0);
    const [releasing, setReleasing] = useState(false);
    const [restarting, setRestarting] = useState(false);
    useEffect(() => (othersLead ? followInvites(() => setHeard(n => n + 1)) : undefined), [othersLead]);
    useEffect(() => (othersLead ? followAdmins(() => setHeard(n => n + 1)) : undefined), [othersLead]);

    if (!isShared() || !seasonId) return <Menu items={items} />;

    // A name where the holder has an author record, the raw id otherwise.
    const holderName = holder ? (authorById(holder)?.name ?? holder) : null;
    const act = fn => () => { fn(seasonId, () => onChange?.()); onChange?.(); };
    const release = { label: 'Release lead', onClick: act(releaseLead), title: 'Your picks stay; whoever claims it next continues from there.' };
    const claim = { label: 'Claim the lead', onClick: act(claimLead), title: 'Your picks reach everybody; nobody else\'s do.' };

    const kept = hasOwnDraft(seasonId);
    const goAlone = [
        { label: 'Draft on your own', onClick: () => onIndependent(true),
            title: kept ? 'Back to your own draft, as you left it.' : 'Make your own picks from here. They stay on this machine.' },
        kept && { label: 'Start yours again from here', onClick: () => setRestarting(true),
            title: 'Replace your own draft with the live one and carry on from there.' },
    ];

    let status, actions = [];
    // Not shown as done until the store says so: a claim can be refused.
    const asked = leadPending(seasonId);
    if (asked) {
        status = asked === 'claim' ? 'Claiming the lead…' : 'Releasing the lead…';
    } else if (independent) {
        status = 'Your own draft';
        // A season only theirs has no live draft to follow.
        actions = [!viewedSeason()?.madeHere && { label: 'Follow the live draft', onClick: () => onIndependent(false), title: 'Yours is kept as it is.' }];
    } else if (!canLead) {
        // Where nobody can ever lead, there is nothing to say about it.
        status = holder ? `Following ${holderName}` : isSharedBuild() ? 'No live draft yet' : null;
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
                    title="Start your own draft again?"
                    message="Your earlier solo picks are replaced by the live draft as it stands. This cannot be undone."
                    confirmLabel="Start again"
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
