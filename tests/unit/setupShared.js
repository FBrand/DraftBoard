import { beforeAll, vi } from 'vitest';
import { bindSettings } from '../../src/utils/sharedSettings';
import { setCurrentUser } from '../../src/utils/permissions';
import { repository } from '../../src/data/repository';

/**
 * For the files that share one set of modules: what a module remembers would
 * otherwise reach the next file, in whatever order they happen to run.
 */
beforeAll(() => {
    // Left on by the file before, they stop every timer in this one.
    vi.useRealTimers();
    globalThis.resetStorage();
    repository.invalidate();
    bindSettings(null);
    setCurrentUser(null);
});
