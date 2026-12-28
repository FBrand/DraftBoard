import { defineConfig } from '@playwright/test';
import shared from './playwright.shared.config.js';

/** The import proof table (tests/proof). Run by hand: sh scripts/full-suite.sh --config playwright.proof.config.js */
export default defineConfig({ ...shared, testDir: './tests/proof', reporter: [['list']] });
