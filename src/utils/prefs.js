/** A preference of this browser. Losing one is nothing; throwing takes the screen down. */
export function rememberPref(key, value) {
    try { localStorage.setItem(key, value); } catch { /* full or private: not remembered */ }
}
