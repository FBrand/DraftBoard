import { defineConfig, devices } from '@playwright/test';
import base from './playwright.fast.config.js';

/**
 * The fast suite's flows, driven at 390px with a real touchscreen.
 *
 * Not a second suite — the same specs, on the device the user reports bugs
 * from. The desktop project proves a flow works with a mouse; this asks whether
 * the same flow is reachable and correct with a finger, where panels are behind
 * toggles and the player card is a modal. Specs that drag with a mouse skip
 * here; touchDrag.spec covers a finger.
 */
export default defineConfig({
    ...base,
    // Fewer workers than the desktop project: rendering a thousand cards at
    // 390px is heavier than at 1600px.
    workers: Number(process.env.WORKERS ?? 2),
    projects: [
        {
            name: 'phone', use: { ...devices['Pixel 5'], viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
            // These set their own phone size: the desktop run is the same run.
            testIgnore: ['**/layout.spec.js', '**/boardZoom.spec.js', '**/touchDrag.spec.js'],
        },
    ],
});
