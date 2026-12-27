import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';

/** Tests look the data up in the seeder's snapshot; it is not in git. */
export default function globalSetup() {
    if (!existsSync('public/seed-snapshot.json')) execSync('npm run seed:snapshot', { stdio: 'inherit' });
}
