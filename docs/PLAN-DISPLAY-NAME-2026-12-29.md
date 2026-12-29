# Experts set their own display name

## What was asked

The user, 29 Dec, after the UI review's item 1 (the roster banner shows an account id):

> Experts set their own display name. default to first name. Use this where possible, also as name
> for auto created board.

## Today

`ensureAuthorRecord` (`utils/auth.js`) takes the Google full name (or the e-mail address) and writes
it to the public `author_names/{uid}` at **every** sign-in; the private record gets it once. Nobody
can change it. `renameAuthor` (`utils/people.js`) has no caller. The official bar, the lead line and
the maintainer line read the private record, which viewers may not read, and fall back to the id.

## Change

1. **Default:** the first word of the Google name; without one, the part of the address before `@`
   (the whole address is not to be published).
2. **One name, one writer:** `records.js` writes `authors/{uid}.n` and `author_names/{uid}.n`
   together. At sign-in the public name is the record's name, never the Google one again. A record
   that still holds the Google full name (or the address), so was never chosen, gets the default.
3. **Setting it:** Manage → "Your Name…", a one-field window, experts only. `renameAuthor` becomes
   this path. No new space on screen.
4. **Use:** the signed-in name in the header; "official … by X"; "Following X"; the maintainer line;
   remarks, chart switcher and the author list of New Board (they read the record or the public name
   already); the board made on entering a season (reads the record already). The three lines that
   read the private record use `voiceName` (public), and show no name rather than an id.
5. Boards that exist keep their names (their owner can rename them).

Rules: no change (`authors` own update keeping `e`; `author_names` own write of `n`, up to 120).
The window limits the name to 40 characters.

## Test

Unit: the default (two-word name, one word, none); a sign-in keeps a chosen name; a never-chosen
full name becomes the first name. Shared build, one spec: sign in, set the name, the header and the
lead line show it, a viewer sees it in the official bar, a new season's board is called by it. The
harness waits for the signed-in name, which changes from the address to the part before `@`.
Then unit, lint, rules tests, phone tests, push to `firebase0.2-upstream`. No merge.

## Added at sign-off (Reviewer, 29 Dec)

1. Whether a name was chosen is stored (one field in the author record, set by "Your Name…").
   Without it the default, also for records that exist; with it a sign-in never touches the name.
   This replaces the comparison with the Google name in point 2.
2. A board made on entering a season takes a free slug, by the same function as `createBoard`.
3. Setting the name writes both documents now, not through the queue; a failure keeps the window
   open with what was typed.
4. The default is cut to 40 characters too.
5. Where there is no name: "An expert".
6. A sign-in writes only what differs.
7. Header, lead line and official bar follow without a reload; before the record is there the header
   shows the default.
8. One sentence in the user guide. No SPEC change.

## Board links by id (the user, 29 Dec)

> U tried to match on names again?

I offered: the board's id in the link instead of the text made from its name, and the free-slug
workaround dropped. The user: "ok."

- `?board=` holds the board id: `useBoardChoice`, `useBoardPlayers` / `resolveBoardPlayers`,
  `useDraftState`, `usePlayerTags`, `PlayerInfoModal`, `ScoutingView` (default: the season's first
  board). `boardBySlug` goes. A link with an unknown value shows the first board, so old
  `?board=dan` links do.
- Point 2 of the sign-off is dropped with it: no `freeSlug`; `createBoard` and `enterSeason` are as
  before. The `g` field stays stored (old-app import and export file names read it).
- Tests that open `?board=<name>` open by id.
