/**
 * The guide split into its tabs, holding only what this reader may see.
 *
 * "# " starts a tab. A block from ":::name" to ":::" is shown to some readers only:
 *   viewer  whoever is no expert       signin  a signed-out reader who can sign in
 *   expert  experts, admins included   shared  anybody where there is a sign-in
 *   admin   admins
 * A tab with nothing left in it is not there.
 */
import { heading } from './renderGuide';

const SHOWN = {
    viewer: r => !r.expert,
    signin: r => r.signIn && !r.expert,
    shared: r => r.signIn,
    expert: r => r.signIn && r.expert,
    admin: r => r.signIn && r.expert && r.admin,
};

export function helpTabs(markdown, reader) {
    const tabs = [];
    let block = null;
    const text = String(markdown ?? '').replace(/<!--[\s\S]*?-->/g, '');
    text.split('\n').forEach((line, n) => {
        const mark = /^:::\s*(\S*)\s*$/.exec(line);
        if (mark) {
            const name = mark[1];
            if (name && (block || !SHOWN[name])) throw new Error(`Line ${n + 1}: ":::${name}" is not expected here.`);
            if (!name && !block) throw new Error(`Line ${n + 1}: ":::" closes nothing.`);
            block = name || null;
            return;
        }
        const top = /^#\s+(.*)$/.exec(line);
        if (top) {
            const { title, id } = heading(top[1]);
            tabs.push({ id, title, lines: [], anchors: [id] });
            return;
        }
        const tab = tabs.at(-1);
        if (!tab || (block && !SHOWN[block](reader))) return;
        const under = /^#{2,4}\s+(.*)$/.exec(line);
        const id = under && heading(under[1]).id;
        if (id) tab.anchors.push(id);
        tab.lines.push(line);
    });
    if (block) throw new Error(`":::${block}" is never closed.`);
    return tabs.filter(t => t.lines.some(l => l.trim()))
        .map(({ lines, ...tab }) => ({ ...tab, body: lines.join('\n') }));
}
