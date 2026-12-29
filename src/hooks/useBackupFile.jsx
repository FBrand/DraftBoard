import React, { useState } from 'react';
import { ConfirmDialog } from '../components/Dialogs';
import ImportModal from '../components/ImportModal';
import RestoreDialog from '../components/RestoreDialog';
import TickedList from '../components/TickedList';
import { importSession, leftOut, sessionFilename } from '../utils/appSession';
import { NO_BACKUP, canBackUp, noteBackup } from '../utils/backup';
import { backupFile } from '../utils/backupFile';
import { downloadText } from '../utils/download';
import { choicesOf, inWords, oldAsBackup, oldOffers, oldQuestions } from '../utils/oldBackup';
import { isOldLocal } from '../utils/oldLocal';
import { createRow } from '../utils/reviewRow';
import { unidentified, withIds, withOwnIds } from '../utils/sessionIds';

/** Whether the file carries published data that could be shown instead. */
const holdsData = (text) => {
  try { return Object.keys(JSON.parse(text).data?.seasons ?? {}).length > 0; } catch { return false; }
};

/** The file, where it is one of the old local app. */
const oldFileOf = (text) => {
  try {
    const parsed = JSON.parse(text);
    return parsed.format === 'draftboard-session' && parsed.version === 1 && isOldLocal(parsed.data ?? {}) ? parsed : null;
  } catch {
    return null;
  }
};

// What an import has to say is shown after the reload it causes. A browser that
// blocks storage throws on touching it.
const keepSaid = (toast) => {
  try { sessionStorage.setItem('import_said', JSON.stringify(toast)); } catch { /* not said */ }
};
const takeSaid = () => {
  try {
    const said = sessionStorage.getItem('import_said');
    sessionStorage.removeItem('import_said');
    return JSON.parse(said);
  } catch {
    return null;
  }
};

/** The file, where it is a backup of the current layout. */
const backupOf = (text) => {
  try {
    const parsed = JSON.parse(text);
    return parsed.format === 'draftboard-session' && parsed.version === 2 ? parsed : null;
  } catch {
    return null;
  }
};

/**
 * Writing a backup file and reading one back: `download` and `chooseFile` for
 * the Backup window, and `windows`, what reading a file asks.
 */
export default function useBackupFile({ isExpertNow, setToast }) {
  // Import replaces every stage's state at once, so it asks first. The file
  // is read before confirming — no point warning about an overwrite that a
  // corrupt file would fail anyway.
  const [pendingImport, setPendingImport] = useState(null);
  /** `here`: only what the page holds, for when the database is out of reach. */
  const handleSessionExport = async ({ here = false } = {}) => {
    if (!canBackUp()) { setToast({ message: NO_BACKUP, tone: 'error' }); return; }
    setToast({ message: 'Reading everything for the file…' });
    try {
      const text = await backupFile({ here });
      downloadText(sessionFilename(), text, 'application/json');
      noteBackup();
      const { missing, read } = JSON.parse(text);
      // Parts an earlier file read are used again: say how old the oldest is.
      const oldest = Object.values(read ?? {}).sort()[0];
      const since = oldest && Date.now() - Date.parse(oldest) > 86_400_000 ? ` Some of it was read on ${new Date(oldest).toLocaleDateString()}.` : '';
      setToast(missing.length
        ? { message: `Exported, but not complete: ${missing.slice(0, 3).join(', ')}.`, tone: 'error' }
        : { message: `Backup downloaded.${since}`, tone: 'success' });
    } catch (err) {
      setToast({ message: `Could not write the file: ${err.message}`, tone: 'error' });
    }
  };
  const exportHere = () => handleSessionExport({ here: true });

  const handleSessionFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    if (oldFileOf(text)) { await openOldFile(file.name, text); return; }
    // No work is taken from such a file for an expert, so there is nobody to ask them about.
    const old = isExpertNow ? null : unidentified(text);
    // An expert's work is in the database: a backup is restored into it, place by place.
    if (!old && isExpertNow) {
      if (await openRestore(text)) return;
    }
    setPendingImport({ name: file.name, text, old });
  };

  /** The confirm a visitor gets, with what they may tick: nothing is ticked for them. */
  const offer = (pending, offers) => {
    setCorrect(false);
    setDrop(false);
    setPendingImport({ ...pending, corrections: offers.corrections, removed: Object.values(offers.removed).flat() });
  };

  /** A file of the old local app: whoever the app cannot match for certain is asked about first. */
  const openOldFile = async (name, raw) => {
    setToast({ message: 'Comparing the file with the published data…' });
    try {
      const text = withOwnIds(raw);
      const ask = await oldQuestions(oldFileOf(text));
      setToast(null);
      if (ask.rows.length) { setPendingImport({ name, text, old: { ...ask, oldLocal: true } }); return; }
      if (isExpertNow) await openRestore(text);
      else offer({ name, text }, ask.offers);
    } catch (err) {
      setToast({ message: `Could not read the file: ${err.message}`, tone: 'error' });
    }
  };

  const [useData, setUseData] = useState(false);
  const [correct, setCorrect] = useState(false);
  const [drop, setDrop] = useState(false);
  const [restoring, setRestoring] = useState(null);
  React.useEffect(() => {
    const said = takeSaid();
    if (said) setToast(said);
  }, [setToast]);
  // For an expert only an older file gets as far as the confirm, and it brings no work.
  const settingsOnly = isExpertNow && pendingImport && leftOut(pendingImport.text);
  const restored = async ({ done, failed, unanswered }) => {
    setRestoring(null);
    // Stages hold what they read at mount: a reload shows what is there now.
    keepSaid({
      message: `Restored: ${done.join(', ') || 'nothing'}.${failed.length ? ` Not restored: ${failed.join('; ')}` : ''}${unanswered.length
        ? ` No answer for: ${unanswered.join(', ')}. It may still arrive; import the file again to check.` : ''}`,
      tone: failed.length || unanswered.length ? 'error' : 'success',
    });
    window.location.reload();
  };
  /** The list of places, where the file is a backup or the old app's. */
  const openRestore = async (text, choices) => {
    const backup = backupOf(text);
    if (backup) { setRestoring({ backup }); return true; }
    const old = oldFileOf(text);
    if (!old) return false;
    setToast({ message: 'Comparing the file with the database…' });
    try {
      setRestoring({ backup: await oldAsBackup(old, choices) });
    } catch (err) {
      setToast({ message: `Could not read the file: ${err.message}`, tone: 'error' });
    }
    return true;
  };

  const applySessionImport = async (reviewed) => {
    const { name, text, old, choices: answered } = pendingImport;
    setPendingImport(null);
    const choices = old?.oldLocal ? choicesOf(old.rows, reviewed) : answered;
    const file = old && !old.oldLocal ? withIds(text, reviewed) : text;
    // Asked about the names first, an expert then gets the list.
    if (old && isExpertNow && await openRestore(file, choices)) return;
    try {
      // A visitor is offered the corrections of those they have just named.
      const offers = old?.oldLocal ? oldOffers(oldFileOf(text), old.published, choices) : null;
      if (offers && (offers.corrections.length || Object.keys(offers.removed).length)) {
        offer({ name, text, choices }, offers);
        return;
      }
      const { said } = await importSession(file, { useData, choices, correct, drop });
      // Shown after the reload.
      if (said) keepSaid({ message: said, tone: 'success' });
      // Every stage keeps its state in its own hook/module, seeded from
      // localStorage at mount — a reload is the honest way to re-seed them
      // all rather than threading setters through five views.
      window.location.reload();
    } catch (err) {
      setToast({ message: err.message, tone: 'error' });
    }
  };

  return {
    download: handleSessionExport,
    downloadHere: exportHere,
    chooseFile: handleSessionFile,
    windows: (
      <>
        {pendingImport?.old && (
          <ImportModal
            title="Import backup?"
            rows={pendingImport.old.rows}
            review={rows => rows.map(r => ({
              ...r,
              review: createRow('session', { name: r.name, position: r.position, school: r.school },
                { draftYear: r.draftYear ?? '' }, pendingImport.old.players, pendingImport.old.players),
            }))}
            note={() => (pendingImport.old.oldLocal
              ? `These are the ones the app cannot match for certain. A line left out leaves that player out of what is imported.${
                // An expert gets the list of places next; for anybody else this is the last step.
                isExpertNow ? '' : ' Importing replaces your current draft, roster, free agency, and scouting data.'}`
              : 'These are the ones the file names without an id. Importing replaces your current draft, roster, free agency, and scouting data.')}
            mayRepeat={!pendingImport.old.oldLocal}
            onConfirm={applySessionImport}
            onCancel={() => setPendingImport(null)}
          />
        )}

        {restoring && <RestoreDialog file={restoring.backup} onDone={restored} onClose={() => setRestoring(null)} />}

        {pendingImport && !pendingImport.old && (
          <ConfirmDialog
            title="Import backup?"
            message={settingsOnly || `Restoring "${pendingImport.name}" replaces your current draft, roster, free agency, and scouting data. This cannot be undone. ${leftOut(pendingImport.text) ?? ''}`}
            confirmLabel={settingsOnly ? 'Import settings' : 'Replace everything'}
            onConfirm={() => applySessionImport()}
            onCancel={() => setPendingImport(null)}
          >
            {pendingImport.corrections?.length > 0 && (
              <>
                <label>
                  <input type="checkbox" checked={correct} onChange={e => setCorrect(e.target.checked)} />{' '}
                  Also take your player corrections from the old app:
                </label>
                <TickedList lines={pendingImport.corrections.map(inWords)} />
              </>
            )}
            {pendingImport.removed?.length > 0 && (
              <>
                <label>
                  <input type="checkbox" checked={drop} onChange={e => setDrop(e.target.checked)} />{' '}
                  Also remove the players you had removed:
                </label>
                <TickedList lines={pendingImport.removed.map(p => p.name)} />
              </>
            )}
            {holdsData(pendingImport.text) && (
              <label>
                <input type="checkbox" checked={useData} onChange={e => setUseData(e.target.checked)} />{' '}
                Show the file's published data too, instead of the current one
              </label>
            )}
          </ConfirmDialog>
        )}
      </>
    ),
  };
}
