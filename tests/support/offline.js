/**
 * The project's own servers and nothing else, whatever a build points at.
 *
 * A browser flag rather than page.route: routing switches the HTTP cache off,
 * and every reload then fetches and compiles the whole app again.
 */
export const offline = {
    args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE *.localhost , EXCLUDE 127.0.0.1'],
};
