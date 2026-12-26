import { readFileSync, readdirSync, statSync } from 'node:fs';
import { expect } from '@playwright/test';

const ROOT = 'data-example';
const walk = dir => readdirSync(dir).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(path).isDirectory() ? walk(path) : [path];
});

/** The folder the build ships with, as path -> text. */
export const example = () => Object.fromEntries(walk(ROOT).filter(p => p.endsWith('.csv'))
    .map(p => [p.slice(ROOT.length + 1), readFileSync(p, 'utf8')]));

/** Serves these files instead of the folder. `listed` adds names that are not there. */
export async function serve(page, files, { listed = [] } = {}) {
    await page.route('**/data/**', (route) => {
        const path = decodeURIComponent(new URL(route.request().url()).pathname.split('/data/')[1]);
        if (path === 'index.txt') return route.fulfill({ body: [...Object.keys(files), ...listed].join('\n') });
        return path in files ? route.fulfill({ body: files[path] }) : route.fulfill({ status: 404, body: '' });
    });
}

export async function loaded(page) {
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    await expect(page.locator('.loading')).toHaveCount(0, { timeout: 60_000 });
}

export async function open(page, view = 'draft') {
    await page.goto(`/?view=${view}`);
    await loaded(page);
}

export function errorsOf(page) {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    return errors;
}

export const manage = async (page, item) => {
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: item }).click();
};
