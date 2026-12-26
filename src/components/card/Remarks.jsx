import React, { useState } from 'react';
import { LIST_FIELDS, open } from './fields';

/**
 * Groups remarks by the season they were written in, newest first.
 *
 * Undated remarks — anything written before remarks carried a season — go last
 * under no heading, because guessing a season for them would be inventing a
 * record rather than showing one.
 */
function bySeason(remarks, seasons) {
    const order = new Map(seasons.map((s, i) => [s.id, i]));
    const groups = new Map();
    (remarks ?? []).forEach(r => {
        const key = r.seasonId ?? '';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
    });
    return [...groups.entries()]
        .sort(([a], [b]) => {
            if (!a) return 1;
            if (!b) return -1;
            return (order.get(a) ?? 99) - (order.get(b) ?? 99);
        })
        .map(([seasonId, items]) => ({
            seasonId,
            label: seasons.find(x => x.id === seasonId)?.year ?? null,
            items,
        }));
}

// Read-only cards show every voice's remarks at once, headed by whose they
// are rather than by field name — what matters when you glance at a player
// mid-draft is who said it, and the +/−/• symbol already says which kind of
// remark it is. Each carries the season it was written in, so a remark from
// two years ago cannot be mistaken for a current read. Voices with nothing to
// say are omitted entirely.
/**
 * What everybody has written, grouped by who wrote it.
 *
 * Named for boards once, and grouped by them: each board's remarks were
 * fetched under that board's author, so an analyst whose voice was not the
 * board's simply did not appear — his notes were stored and not shown. A
 * remark is a person's opinion and has no board in it.
 */
export function VoiceNotes({ voices, seasons }) {
    const withContent = (voices ?? []).filter(b => b.remarks?.length);
    if (!withContent.length) return null;

    return (
        <div className="scouting-board-notes">
            {/* Kind first, person underneath.
                What you want off a read-only card is what people think of the
                player, and the answer to that is "here is what everyone likes
                about him, here is what everyone doubts". Person-first buried
                that: it made you read three separate opinions end to end and
                assemble the comparison yourself. This way the disagreement is
                the thing on screen — everyone's strengths together, then
                everyone's weaknesses.

                A kind nobody has written under is left out, and so is a person
                with nothing to say under that kind. */}
            {LIST_FIELDS.map(f => {
                const perVoice = withContent
                    .map(b => ({ ...b, mine: b.remarks.filter(r => r.kind === f.kind) }))
                    .filter(b => b.mine.length);
                if (!perVoice.length) return null;

                return (
                    <div key={f.kind} className={`scouting-list-field ${f.cls}`}>
                        <div className="scouting-list-label">{f.label}</div>
                        {perVoice.map(b => (
                            <div key={b.voiceId} className="scouting-board-notes-group">
                                <div className="scouting-board-notes-header">{b.label}</div>
                                {bySeason(b.mine, seasons).map(group => (
                                    <div key={group.seasonId || 'undated'} className="scouting-season-group">
                                        {group.label && <div className="scouting-season-label">{group.label}</div>}
                                        <ul className="scouting-bullet-list">
                                            {group.items.map(r => (
                                                <li key={r.id} className={`scouting-remark ${f.cls}`}>
                                                    <span className="scouting-remark-symbol" aria-label={f.label}>{f.symbol}</span>
                                                    <span>{r.text}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                ))}
                            </div>
                        ))}
                    </div>
                );
            })}
        </div>
    );
}

/**
 * One kind of remark — strengths, weaknesses or notes — as a running log
 * rather than a list.
 *
 * Remarks accumulate across seasons and are grouped by the one they were
 * written in. Adding always stamps the CURRENT season, even while an old
 * board is on screen: a note written today is a note from today.
 */
export function RemarkList({ label, symbol, cls, kind, remarks, seasons, onAdd, onRemove, readOnly }) {
    const [draft, setDraft] = useState('');
    const mine = (remarks ?? []).filter(r => r.kind === kind);

    const add = () => {
        const v = draft.trim();
        if (!v) return;
        onAdd(kind, v);
        setDraft('');
    };

    if (readOnly && !mine.length) return null;

    return (
        <div className={`scouting-list-field ${cls ?? ''}`}>
            <div className="scouting-list-label">{label}</div>
            {bySeason(mine, seasons).map(group => (
                <div key={group.seasonId || 'undated'} className="scouting-season-group">
                    {group.label && <div className="scouting-season-label">{group.label}</div>}
                    <ul className="scouting-bullet-list">
                        {group.items.map(r => (
                            <li key={r.id}>
                                <span className="scouting-remark-symbol" aria-hidden="true">{symbol}</span>
                                <span className="scouting-remark-text">{r.text}</span>
                                {!readOnly && open(r) && (
                                    <button type="button" onClick={() => onRemove(r.id)}
                                        aria-label={`Remove ${label.toLowerCase()} item`}>&times;</button>
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
            {!readOnly && (
                <div className="scouting-list-add">
                    <input
                        type="text"
                        value={draft}
                        placeholder={`Add ${label.toLowerCase()}...`}
                        onChange={e => setDraft(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
                    />
                    <button type="button" onClick={add}>+</button>
                </div>
            )}
        </div>
    );
}
