import { repository } from './repository';
import { setSetting } from '../utils/records';
import { bindSettings, settingsChanged } from '../utils/sharedSettings';

const SETTINGS = 'settings';

/**
 * One document for the app-wide settings: experts write it, everybody reads
 * it, and a viewer's own change stays in his private layer like any other.
 */
export function bindSharedSettings() {
    bindSettings({
        get: key => repository.get(SETTINGS, 'app')?.[key],
        set: (key, value) => setSetting('app', { [key]: value }, { merge: true }),
    });
    repository.follow(SETTINGS, settingsChanged);
    return repository.ready(SETTINGS).then(settingsChanged);
}
