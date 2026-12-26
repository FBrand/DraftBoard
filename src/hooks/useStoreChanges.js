import { useEffect, useState } from 'react';
import { repository } from '../data/repository';

/**
 * A number that rises whenever one of these collections changes: a view that
 * reads the store while drawing is drawn again, and can list it as what its
 * memos depend on. Listening only; following a collection is the caller's.
 *
 * @param {string[]} paths
 */
export default function useStoreChanges(paths) {
    const [changes, setChanges] = useState(0);
    const key = paths.join('\n');
    useEffect(() => {
        const heard = () => setChanges(n => n + 1);
        const stops = key.split('\n').filter(Boolean).map(path => repository.subscribe(path, heard));
        // What changed between the draw and this moment was not heard.
        heard();
        return () => stops.forEach(stop => stop());
    }, [key]);
    return changes;
}
