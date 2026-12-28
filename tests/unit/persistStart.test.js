import { describe, it, expect, vi, afterEach } from 'vitest';
import { requestPersistentStorage } from '../../src/utils/appStorage';

afterEach(() => vi.unstubAllGlobals());

describe('at the start', () => {
    it.each(['Chrome/131.0', 'Gecko/20100101 Firefox/133.0'])('the browser is asked to keep the data: %s', async (userAgent) => {
        const persist = vi.fn(async () => true);
        vi.stubGlobal('navigator', { userAgent, storage: { persist } });
        requestPersistentStorage();
        expect(persist).toHaveBeenCalledOnce();
    });
});
