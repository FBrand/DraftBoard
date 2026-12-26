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
                <span>{this.props.onExport
                    ? 'This screen stopped working. The other tabs may still work.'
                    : 'The app stopped working. Reload to go on.'}</span>
                <button type="button" className="action-pill" onClick={() => window.location.reload()}>Reload</button>
                {this.props.onExport && (
                    <button type="button" className="action-pill" onClick={this.props.onExport}>Save to a file</button>
                )}
            </div>
        );
    }
}
