import React from 'react';

/** The last line of defence: one stage failing must not leave a blank page on air. */
export default class ErrorBoundary extends React.Component {
    state = { error: null };

    static getDerivedStateFromError(error) {
        return { error };
    }

    componentDidCatch(error, info) {
        console.error(error, info.componentStack);
    }

    render() {
        if (!this.state.error) return this.props.children;
        return (
            <div className="season-banner" role="alert">
                <span>This screen stopped working. The other tabs may still work.</span>
                <button type="button" className="action-pill" onClick={() => window.location.reload()}>Reload</button>
                <button type="button" className="action-pill" onClick={this.props.onExport}>Save to a file</button>
            </div>
        );
    }
}
