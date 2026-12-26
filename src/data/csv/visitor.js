/** Who this browser is. Nobody signs in; its own draft and charts need an owner. */
import { prefixedId } from '../../utils/ids';

const KEY = 'csv_visitor_id';
let id = null;

export function visitorId() {
    if (id) return id;
    try { id = localStorage.getItem(KEY); } catch { /* unreadable */ }
    if (!id) {
        id = prefixedId('v');
        try { localStorage.setItem(KEY, id); } catch { /* full: for this page only */ }
    }
    return id;
}
