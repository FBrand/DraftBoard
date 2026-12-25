import React from 'react';

/** Choosing whose board is on screen. A drop-down, so the header does not grow with the experts. */
export default function BoardSwitcher({ boards, activeId, onSelect, label = 'BOARD' }) {
    const list = boards ?? [];
    if (!list.length) return null;
    return (
        <label className="board-switcher">
            <span className="switcher-label">{label}</span>
            <select className="rv-ctrl-btn header-select board-select" aria-label="Board" value={activeId ?? ''}
                onChange={e => onSelect(list.find(b => b.id === e.target.value))}>
                {activeId == null && <option value="" disabled>—</option>}
                {list.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
            </select>
        </label>
    );
}
