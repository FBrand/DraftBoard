import React from 'react';
import { onAuthChange, signInExpert, signOutExpert, recheckAccess, refusalSaid } from '../utils/auth';
import { canSignIn } from '../utils/session';
import { unsentBeforeLeaving } from '../utils/sync';
import { voiceName } from '../utils/people';
import { AUTHOR_NAMES } from '../utils/records';
import useStoreChanges from '../hooks/useStoreChanges';
import { ConfirmDialog } from './Dialogs';

/** What was on screen held this person's unsent changes: the page starts again without them. */
const leave = async () => { await signOutExpert(); window.location.reload(); };

/**
 * Who you are signed in as, and the way to change it.
 *
 * Silent on a local build, like SyncStatus: with no shared database there is
 * nobody to be, and a "Sign in" button that cannot lead anywhere is worse than
 * no button. So this renders nothing unless the app was built to talk to
 * Firebase.
 *
 * It is also silent for a viewer who has never signed in — which is almost
 * everybody, and the case the app is FOR. A viewer is signed in anonymously so
 * his play-along has an identity of its own; telling him so would be answering
 * a question he did not ask. He gets one small, unobtrusive way in, because the
 * ten people who need it have to find it somewhere.
 *
 * The popup is deliberate and lives in auth.js: no password is ever typed into
 * this app.
 */
export default function SessionUser() {
    const [user, setUser] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    const [problem, setProblem] = React.useState(null);
    const [leaving, setLeaving] = React.useState(0);

    // Subscribed even on a local build — the hook is free and calling hooks
    // conditionally is not allowed. The render below is what goes quiet.
    React.useEffect(() => onAuthChange(setUser), []);
    useStoreChanges([AUTHOR_NAMES]);

    if (!canSignIn()) return null;

    // `isAllowed` rather than `!isAnonymous` — a Google sign-in that failed
    // the email2author check is not an expert, and auth.js never sets this
    // true for one. See permissions.js for the same rule stated the same way.
    const expert = !!user && !!user.isAllowed;

    // A real Google session that could not be checked against email2author
    // yet — offline, a blip, rules not deployed. Distinct from "never signed
    // in" on purpose: a bare "Sign in" button here would look identical to
    // that and give a legitimate expert no clue he already has a session
    // sitting unconfirmed. See auth.js's shape()/recheckAccess().
    const unconfirmed = !!user && !!user.unconfirmed;

    const attempt = async (fn) => {
        setBusy(true);
        setProblem(null);
        try {
            await fn();
        } catch (err) {
            // A closed popup is not an error worth shouting about; anything
            // else is worth saying out loud rather than failing silently. A
            // Firebase Auth error has a `.code` worth showing as-is; a plain
            // Error (the invite rejection, for one) does not, and its
            // `.message` is the whole point of throwing it in the first
            // place — falling straight to "Sign-in failed" for those was
            // silently discarding the one message this was built to show.
            const code = err?.code ?? '';
            if (!/popup-closed-by-user|cancelled-popup-request/.test(code)) {
                setProblem(code || err?.message || 'Sign-in failed');
            }
        } finally {
            setBusy(false);
        }
    };

    if (expert) {
        return (
            <span className="session-user">
                <span className="session-user-name" title={user.email ?? user.name}>{voiceName(user.id) ?? user.name}</span>
                <button
                    type="button"
                    className="view-tab"
                    disabled={busy}
                    onClick={async () => {
                        setBusy(true);
                        const left = await unsentBeforeLeaving();
                        setBusy(false);
                        if (left) setLeaving(left);
                        else attempt(leave);
                    }}
                    title="Stop writing to the shared boards and go back to watching"
                >Sign out</button>
                {leaving > 0 && (
                    <ConfirmDialog
                        title="Sign out with unsaved changes?"
                        message={`${leaving} change${leaving === 1 ? ' has' : 's have'} not reached the database. ${leaving === 1 ? 'It stays' : 'They stay'} in this browser for when you sign in here again. If somebody else changes the same thing here first, yours is dropped.`}
                        confirmLabel="Sign out"
                        onConfirm={() => { setLeaving(0); attempt(leave); }}
                        onCancel={() => setLeaving(0)}
                    />
                )}
            </span>
        );
    }

    if (unconfirmed) {
        return (
            <span className="session-user">
                <span className="session-user-problem" role="status">
                    Signed in as {user.email ?? user.name} — could not confirm access yet
                </span>
                {problem && <span className="session-user-problem" role="status">{problem}</span>}
                <button
                    type="button"
                    className="view-tab"
                    disabled={busy}
                    onClick={() => attempt(recheckAccess)}
                    title="Try checking your access again, without signing in again"
                >{busy ? 'Retrying…' : 'Retry'}</button>
            </span>
        );
    }

    return (
        <span className="session-user">
            {(problem ?? refusalSaid()) && <span className="session-user-problem" role="status">{problem ?? refusalSaid()}</span>}
            <button
                type="button"
                className="view-tab"
                disabled={busy}
                onClick={() => attempt(signInExpert)}
                title="For analysts who publish boards. Everyone else can use the app without signing in."
            >{busy ? 'Signing in…' : 'Sign in'}</button>
        </span>
    );
}
