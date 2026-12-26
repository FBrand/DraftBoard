/**
 * Who is signed in, and whether they may publish, for the backend to ask.
 *
 * The sign-in code answers, by handing itself over when it loads. A leaf, so
 * that the data layer does not import it: it reaches the player registry and
 * the boards, and those reach the data layer.
 */
let source = null;
let told = false;

/** @param {{currentUserId: () => string|null, isExpert: () => boolean}} answers */
export function answerWho(answers) { source = answers; }

function asked() {
    // Silence here would file every write as a visitor's own.
    if (!source && !told) {
        told = true;
        console.error('Nothing says who is signed in: auth.js is not loaded, so nothing will be published.');
    }
    return source;
}

export const currentUserId = () => asked()?.currentUserId() ?? null;
export const isExpert = () => asked()?.isExpert() ?? false;
