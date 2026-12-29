import React, { useState } from 'react';
import ImportModal from '../components/ImportModal';
import { getSessionTeam } from '../utils/appSettings';
import { readCsvFile } from '../utils/csvFile';
import { downloadText } from '../utils/download';
import { applyRosterRows, reviewRosterRows, rosterNote, rowsFromChart } from '../utils/rosterImport';
import { formatRosterList, parseRosterList, ROSTER_COLUMNS } from '../utils/rosterList';
import { SPECIALIST_IDS, fetchAdapterRoster, parseHTMLToRoster } from '../utils/rosterState';
import { ensureAllPlayers } from '../utils/seasonPlayers';

/**
 * A depth chart read in (file, fetch, pasted source) and written out, and the
 * two windows reading one opens.
 */
export default function useRosterFiles({ state, history, setToast }) {
    const [pendingImport, setPendingImport] = useState(null);
    const [isPasting, setIsPasting] = useState(false);
    const [pastedHtml, setPastedHtml] = useState('');

    // An import is a proposal: every row is reviewed before anything is stored.
    const handleBootstrap = async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        const rows = parseRosterList(await readCsvFile(file));
        if (!rows.length) {
            setToast({ message: 'No players found in that file. It needs a name column.', tone: 'error' });
            return;
        }
        await ensureAllPlayers();
        setPendingImport({ rows, layout: state.positionConfig });
    };

    // A pasted or fetched chart brings its own position rows.
    const reviewChart = async (parsed) => {
        const rows = rowsFromChart(parsed);
        if (!rows.length) throw new Error('No players found in that source.');
        await ensureAllPlayers();
        setPendingImport({ rows, layout: parsed.positionConfig });
    };

    const applyImport = (reviewed) => {
        history.reset(applyRosterRows(reviewed, pendingImport.layout));
        setPendingImport(null);
    };

    const handleFetchAdapter = async () => {
        try {
            await reviewChart(await fetchAdapterRoster());
        } catch (err) {
            setToast({ message: 'Failed to fetch roster: ' + err.message, tone: 'error' });
        }
    };


    const downloadTemplate = () => {
        downloadText('roster_template.csv', `${ROSTER_COLUMNS.join(',')}\n`);
    };


    const handleExport = () => {
        const csv = formatRosterList(state);
        downloadText('roster.csv', csv);
    };

    const handlePasteHtml = async () => {
        if (!pastedHtml.trim()) return;
        try {
            await reviewChart(parseHTMLToRoster(pastedHtml));
            setIsPasting(false);
        } catch (err) { setToast({ message: 'Could not parse pasted roster: ' + err.message, tone: 'error' }); }
    };

    // The paste-source flow is a modal now rather than a whole-screen mode,
    // so the depth chart stays visible behind it.
    const pasteDialog = isPasting && (
        <div className="modal-overlay" onClick={() => setIsPasting(false)}>
            <div className="modal-content roster-paste-box" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>Paste depth chart source</h2>
                    <button className="close-btn" onClick={() => setIsPasting(false)}>&times;</button>
                </div>
                <textarea
                    className="roster-paste-textarea"
                    placeholder="Paste the page source (Ctrl+U on the depth chart page)..."
                    value={pastedHtml}
                    onChange={e => setPastedHtml(e.target.value)}
                />
                <div className="modal-footer">
                    <button onClick={() => setIsPasting(false)} className="cancel-pill">Cancel</button>
                    <button onClick={handlePasteHtml} className="save-pill" disabled={!pastedHtml.trim()}>Process</button>
                </div>
            </div>
        </div>
    );

    const reviewWindow = pendingImport && (
        <ImportModal
            title="Import this roster?"
            rows={pendingImport.rows}
            review={rows => reviewRosterRows(rows, getSessionTeam())}
            note={reviewed => rosterNote(reviewed, pendingImport.layout)}
            spots={[...pendingImport.layout.offense, ...pendingImport.layout.defense].map(r => r.label).concat(SPECIALIST_IDS)}
            onConfirm={applyImport}
            onCancel={() => setPendingImport(null)}
        />
    );

    return {
        chooseFile: handleBootstrap,
        fetchChart: handleFetchAdapter,
        openPaste: () => setIsPasting(true),
        downloadTemplate,
        exportCsv: handleExport,
        reviewWindow,
        pasteWindow: pasteDialog,
    };
}
