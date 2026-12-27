/** A session file of the first layout, as the app wrote it until version 2. */
import { device } from '../../src/data/device';
import { repository } from '../../src/data/repository';
import { held } from '../../src/data/sessionRecords';
import { ownedKeys } from '../../src/utils/appStorage';

export function oldFile() {
    const data = held(device.records());
    ownedKeys().forEach((k) => { data[k] = localStorage.getItem(k); });
    return JSON.stringify({
        format: 'draftboard-session', version: 1, exportedAt: new Date().toISOString(),
        owner: { id: repository.identity(), expert: repository.isExpert() }, data,
    }, null, 2);
}
