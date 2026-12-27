/** This browser's own store (see deviceStore.js), one database per deployment. */
import { storageName } from './storagePrefix';
import { createDeviceStore } from './deviceStore';
import { indexedBacking } from './indexedBacking';

export const device = createDeviceStore(indexedBacking(`draftboard_${storageName}`));
