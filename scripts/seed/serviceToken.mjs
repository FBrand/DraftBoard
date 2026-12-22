/** A Firestore access token from a service-account key, signed here rather
 *  than with firebase-admin, which is not a dependency of this project. */
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const b64url = (buf) => Buffer.from(buf).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function accessToken(keyPath) {
    const key = JSON.parse(readFileSync(keyPath, 'utf8'));
    if (!key.client_email || !key.private_key) {
        throw new Error(`${keyPath} does not look like a service-account key (no client_email / private_key).`);
    }
    const now = Math.floor(Date.now() / 1000);
    const claim = {
        iss: key.client_email,
        scope: 'https://www.googleapis.com/auth/datastore',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600,
    };
    const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify(claim))}`;
    const signer = createSign('RSA-SHA256');
    signer.update(unsigned);
    const jwt = `${unsigned}.${b64url(signer.sign(key.private_key))}`;

    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion: jwt,
        }),
    });
    const body = await res.json();
    if (!res.ok || !body.access_token) {
        throw new Error(`Could not get an access token (HTTP ${res.status}): ${JSON.stringify(body).slice(0, 200)}`);
    }
    return body.access_token;
}

// ---------------------------------------------------------------------------
// Firestore REST
//
// A service-account token is not subject to security rules, which is the only
// way the two impersonating writes can happen at all.
// ---------------------------------------------------------------------------
