import React, { useEffect, useState } from 'react';
import DepthChartGrid from './DepthChartGrid';
import { watchChart } from '../utils/sharedCharts';

/** Somebody else's chart, or the official one: the same grid, to look at. */
export default function ViewedChart({ stage, scope, brand, title, selector, masterPlayers, draftedPlayers, onInfoOpen, showPracticeSquad = true }) {
    // null until read; `chart: null` once read and empty.
    const [read, setRead] = useState(null);

    useEffect(() => watchChart(
        stage, scope,
        chart => setRead({ chart }),
        () => setRead({ failed: true }),
    ), [stage, scope]);

    const chart = read?.chart;

    return (
        <div className="roster-view">
            <div className="top-panel">
                <div className="roster-brand">
                    <span className="roster-brand-name">{brand}</span>
                    <span className="roster-brand-sub">{title}</span>
                </div>
                <div style={{ width: '20px' }} />
                {selector}
                <div style={{ flex: 1 }} />
            </div>
            <div className="official-bar" role="status">
                <span className="official-bar-state">
                    {!read ? 'Loading…'
                        : read.failed ? 'Could not read it.'
                            : !chart ? 'Nothing here yet.'
                                : 'You are looking at this one; it cannot be changed here.'}
                </span>
            </div>
            {chart && (
                <DepthChartGrid
                    readOnly
                    showPracticeSquad={showPracticeSquad}
                    positionConfig={chart.positionConfig}
                    depthChart={chart.depthChart}
                    reserve={chart.reserve}
                    cuts={chart.cuts}
                    masterPlayers={masterPlayers}
                    draftedPlayers={draftedPlayers}
                    onInfoOpen={onInfoOpen}
                />
            )}
        </div>
    );
}
