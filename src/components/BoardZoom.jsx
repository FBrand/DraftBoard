import React from 'react';
import { createPortal } from 'react-dom';

/** Smaller and larger for a board on a phone. Outside the board, so it keeps its own size. */
export default function BoardZoom({ zoom, onZoom }) {
    const step = by => onZoom(Math.min(1, Math.max(0.3, +(zoom + by).toFixed(2))));
    return createPortal(
        <div className="roster-zoom-ctrl board-zoom">
            <button type="button" className="rv-zoom-btn" aria-label="Zoom out" onClick={() => step(-0.1)}>−</button>
            <span className="rv-zoom-label">{Math.round(zoom * 100)}%</span>
            <button type="button" className="rv-zoom-btn" aria-label="Zoom in" onClick={() => step(0.1)}>+</button>
        </div>,
        document.body,
    );
}
