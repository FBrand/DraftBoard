# Audit of `docs/ARCHITECTURE-2026-12-21.md`

Fresh read, no access to the author's reasoning. Checked against the code at
`043c404` on `firebase0.2` (the document says `b839f1c`; `043c404` is the
commit that adds the document itself, one commit ahead — no substantive code
changed between them). `npm run test:unit` run: 745/745 green, matches the
document's count. `npx eslint .` clean. `npm run test:rules` not run (JVM
emulator, out of scope for the time budgeted).

## 1. The three load-bearing factual claims

**All three confirmed, file:line, by direct reading and by a throwaway repro
test (deleted afterward, not committed).**

- **`addProspect` does not mint a `players/{id}` record — CONFIRMED.**
  `src/utils/prospects.js:175-188` calls `writeProspect(seasonId(), aboutKey(...), player)`
  only. No `playerRegistry` import, no `resolve`/`resolveAll`/`rename` call
  anywhere in the function. Repro: after `addProspect({name:'Zzz Testguy',...})`,
  `repository.all('players')` contains no matching document.

- **`entryDocId` falls back to a name-derived key — CONFIRMED, exact text.**
  `src/data/boardEntries.js:103-105`:
  ```js
  export function entryDocId(boardId, entry) {
      return entry.playerId || identityKey(entry.name, entry.position);
  }
  ```

- **`inPools` has no reader in `src/` — CONFIRMED.**
  `grep -rn "inPools" src/ scripts/` finds exactly one write site
  (`scripts/seed/stampPools.js:48-50`) and the field definition
  (`src/data/fieldNames.js:107`). No `array-contains` query against it, no
  other reference, anywhere under `src/`.

## 2. The causal narrative built on those three facts — the one place the document overreaches

The document states (§1, line 32): *"Verified, and this is the mechanism
behind all three reports."* That line is not supported to the standard the
rest of the document holds itself to. I reproduced the described mechanism
directly and it does **not** fire the way the document says, for the ordinary
single-session case:

`useBoardRankings.loadPools` (`src/hooks/useBoardRankings.js:118-187`) already
contains a compensating path the document does not mention. After building the
pool union, it resolves any player with no known id via
`storedIdFor`/`resolveAll` — and `resolveAll`'s `create` option **defaults to
`true`** (`src/utils/playerRegistry.js:282`). I replicated this pipeline by
hand against the real functions (not the hook, which needs jsdom this suite
doesn't run) and a freshly-added, never-ranked prospect gets a registry id
minted and attached (`ids[prospectIdx] = 'p_0jue33jr'`, non-null) **before**
`ScoutingView` ever calls `saveEntry`. Since `ScoutingView` already threads
`player.id → entry.playerId` (`src/components/ScoutingView.jsx:292,349`),
by the time `entryDocId` runs, `entry.playerId` is already populated and the
`identityKey` fallback is dead code for this path, today.

This does not refute the three underlying facts, and it does not mean B1-B4
are unnecessary — the masking mechanism is itself exactly the kind of
read-path name-matching the document's own I9 says should not exist (see
§3 below), and it is fragile in ways a single-process repro cannot surface:
two analysts' clients independently running this same `resolveAll` against
the *same* newly-added prospect, before either client's mint has synced to
Firestore, will mint **two different ids for one person** — a real,
plausible mechanism for exactly the class of symptom reported (a player who
looks different depending which board/device you're on), but it is a race
condition across writers, not "ranking him files his placement under a
name-derived string." The document should either produce an actual repro
(failing browser test, or a trace of the real October incident) for the
claimed mechanism, or restate §1's root cause in terms of the race it
actually is. As written, the three facts are correct; the sentence that
welds them into "the mechanism behind all three reports" is asserted, not
demonstrated — and the one case I could check by direct measurement didn't
hold up as stated. This matters because the document otherwise insists
"what has repeatedly failed here is tests passing over broken code," and
holds itself to measurement over reasoning everywhere else (§7) — this is the
one place reasoning substitutes for a measurement the document had the tools
to make.

**The 2027-blank-board claim does not have this problem** — I traced it
independently (`castFromEntries` → `unionOfFiles` → `applyProspects`, all
empty when a season has zero board entries and zero prospects) and it holds
exactly as stated, with no masking path: `files[boardId]` is `null` for every
board, `unionOfFiles` returns `[]`, done.

## 3. The domain model

Ordered by how much damage each would do if built as written.

**3a. (Moderate) I1 is stated as an absolute and is not one; the document's own
storage table contradicts it, and doesn't say so.**
§3 states I1 as: *"Every reference to a person is a `players/{id}`. No
document id or field anywhere is derived from a name."* §5's own storage
table, two pages later, lists `seasons/{s}/prospect_edits/{aboutKey}` and
`seasons/{s}/prospect_hidden/{aboutKey}` as **unchanged** — both still keyed
by `aboutKey` (name+position+school), by design (§2.3: "they are statements
about a file player"). That's a real distinction, but it is exactly the kind
of name-derived key that produced the registry's own duplicate-player history
(CLAUDE.md's nameMatcher section: "Francis Mauigoa... seven players are in
the live registry twice"). A hide marker that silently stops matching because
the source CSV's spelling of a name changes is the same bug class I1 exists
to close, just scoped to two collections instead of placements. The document
should either narrow I1's wording to exclude these two collections explicitly,
or fold them into the B-phase (key them by the resolved player id too, now
that every file player resolves to one via the existing `resolveAll` path
anyway).

**3b. (Low-moderate) Hidden/edited players are not mentioned in the new
derivation at all.** §2.2 defines `cast(seasonId) = players where inPools ∋
seasonId` and `boardView = cast ⟕ placements`, with no term for hidden or
edited. Today, hiding a rankings-file player is handled entirely inside
`applyProspects` (`src/utils/prospects.js:284-299`), which is the function the
new model replaces. If hidden-filtering isn't explicitly relocated into
`cast()` or `boardView()` during Phase B, every previously-hidden file player
reappears on every board the moment B ships. The document names the
collections that survive (§2.3) but never says which new function consults
them. This is exactly the "fixed one half of the path" failure pattern the
brief warned about — not yet manifest, because B hasn't been built, but
unaddressed in the plan as written.

**3c. (Low) Deletion of an in-app player is not reconciled with `inPools`.**
`deletePlayer` on an in-app player removes the provenance document
(`removeProspect`) outright; `BUGS.md` line 705 confirms this is gated to
*untouched* players only (nobody has ranked him anywhere), so today it's
safe. Under B1, the same player now has a real `players/{id}` record with
`inPools` set. The plan (B1, B6) says what adds a season to `inPools`; it
never says what removes one, or what `deletePlayer` is supposed to do to the
registry record once prospects stop being the only record of him. Low
severity only because the existing untouched-only guard means there's no
live data at stake yet, but Phase B as scoped doesn't close this before
shipping.

**3d. (Informational, not a defect) `inPools`'s stated purpose in
`fieldNames.js` is already superseded by the document's own Phase F
conclusion, and nothing updates the comment.** `fieldNames.js:90-100` says
`inPools` exists so a registry *listener* can be scoped to one season,
saving ~400 reads. §Phase F directly rejects that idea for a different
reason ("Registry-by-reference is struck: the season genuinely needs 720 of
720 player records") — which doesn't contradict using `inPools` for `cast()`
(a pure in-memory filter over an already-fully-loaded registry), but it does
mean the comment that currently justifies the field's *existence* describes
an optimization the architecture document itself says doesn't work. Worth a
one-line fix when B lands so the next reader isn't told two different reasons
for the same field.

**3e. (Low) B5's "read-side resolution, no rewrite pass" undersells the write
it triggers.** `writeEntries` (`src/data/boardEntries.js:179-247`) is always
handed the *whole* board and deletes any currently-stored id not reproduced
in the new write (`current.forEach((_doc, id) => { if (!seen.has(id))
changes.push({id, doc: null}); })`). Once B4 removes the `identityKey`
fallback and B5 makes `readEntries` present every legacy name-keyed entry
with its resolved `playerId`, the *very next* ordinary edit to that board
recomputes `entryDocId` for every entry in the whole pool and finds none of
them under their old key — so one drag on a 328-entry board produces up to
~656 document operations (328 deletes of the old keys + 328 writes under the
new ones) in that single commit, not the single-document diff `writeEntries`
exists to produce. Not unsafe — `firebaseAdapter.js`'s existing
`chunk()`/`BATCH_LIMIT = 500` already splits batches over Firestore's hard
500-op limit, so it won't throw — but it is a real one-time write-amplification
the "no rewrite pass" phrasing in B5 doesn't prepare anyone for, and the
chunked commit is explicitly non-atomic across the boundary (the adapter's own
comment at line 232-239 says so). Worth a sentence in B5, not a redesign.

**What is sound and I will not pad with more agreement:** the left-join
formalization (`boardView = cast ⟕ placements`) is the right fix for the
blank-2027-board bug specifically — I traced that one myself with no masking
path found, confirmed above. The split of `boardRegistry` in Phase D matches
what's actually tangled in that file. The I3/"not loaded ≠ empty" framing
matches the exact shape of nine bugs already logged and fixed in `BUGS.md`
(B1, B4, B10, B11, B12, B13) — this document is not inventing a new category
of risk, it's naming one the project has already paid for repeatedly.

## 4. Ordering and hidden dependencies

**A1 (storeAdapter.load retry poisoning) — confirmed correctly diagnosed,
confirmed correct fix location.** `src/data/storeAdapter.js:65-77`:
`read.add(path)` runs before the `await store.ready(path)`, unconditionally.
`repository.ready()` (`src/data/repository.js:151-155`) deliberately does
*not* add to its own `loaded` set on a failed read, specifically so a later
call retries — but that retry calls `adapter.load(path)` again, which now
short-circuits on `read.has(path)` and returns the stale `store.view(path)`
without ever calling `store.ready` again. The repository's own retry
machinery is real and is defeated one layer down. `store.readiness(path).failed`
(`src/data/store.js:220-227`, set `false` on success at line 179, `true` on
failure at 251/428) is exactly the signal the proposed fix needs. Sound.

**A2 (`resolvePlayer` without `create:false` on the pick path) — confirmed.**
`src/hooks/useDraftState.js:538,593` both call `resolvePlayer({...})` with no
options; `resolveAll`'s default is `create: true`
(`src/utils/playerRegistry.js:282`). Line 905 in the same file already uses
`{ create: false }` for the same kind of lookup, so the fix is applying an
existing pattern consistently, not inventing one.

**A3 (`claimLead` vs. revoked-lead rules) — confirmed.** `firestore.rules`
has an explicit `ownerRevoked()` branch (line 165) threaded through board and
draft-lead permission checks; `src/data/draftStore.js:146-152` has no such
branch and refuses unconditionally when anyone else holds the lead, revoked
or not.

**A4 (`readAll` swallowing corruption) — confirmed.**
`src/data/localAdapter.js:50-58` returns `{}` on a JSON parse failure, inside
a bare `catch`, indistinguishable from "collection genuinely empty."

**Phase ordering:** B4 (remove the `identityKey` fallback) correctly depends
on B1. I checked whether it also implicitly depends on work the document
schedules *after* it, in Phase C or D — specifically a29b6e9's "preserve
`playerId` in `ScoutingView.saveEntry()`/`ScoutingControls.commit()`" item,
since that's what makes a resolved id survive an edit on master. It doesn't:
`firebase0.2`'s current `ScoutingView.jsx:286-292,349` already threads
`player.id → entry.playerId` independently of that commit. So B4 is not
secretly blocked on D3. I did not find a case where a later phase blocks an
earlier one.

**Diff-size claims (Phase C) spot-checked and roughly correct**, not
rounded-up guesses: `git diff a29b6e9 HEAD -- src/hooks/useDraftState.js`
reports 207+100=307 lines changed (document says "309"); `App.jsx` reports
69+45=114 (document says "116"); `boardEntries.js` reports 79+22=101
(document says "103"). `src/utils/boardPlayers.js`,
`tests/unit/boardPlayers.test.js` and `tests/unit/workflowRepro.test.js` are
confirmed absent from `firebase0.2` HEAD, matching "three files... drop in
clean." The "13 files" count matches a29b6e9's own diff stat exactly
(excluding `package.json`/`package-lock.json`).

## 5. What the plan misses

- **§3a/3b/3c above** (name-derived `aboutKey` surviving in two collections;
  hidden/edited players absent from the new `cast()`/`boardView()`
  definitions; deletion vs. `inPools` reconciliation).
- **The I9 enumeration is incomplete.** §3 says I9 "is violated by
  `draftPlayer`" and names that as the one example alongside A2's fix. The
  far larger-scale instance is `useBoardRankings.js:164`
  (`resolveAll(unresolved.map(i => union[i]))`, implicit `create:true`),
  which runs on *every* pool load, not once at import, and is the mechanism
  that (per §2 above) currently masks the addProspect-minting gap. The
  document's own stated fix for I9 ("`create: false` everywhere but import")
  does not list this call site, and it is the one that actually matters for
  B1's gate to mean what it says — if B1 ships and this call site keeps its
  default, nothing changes about the race condition in §2.
- **README.md is stale on this branch and nobody's fixed it being pointed
  at the wrong description, not just network calls.** The document's hygiene
  item ("the false README claim about network calls") undersells it: the
  README's own "## Branches" section (line 94-96) states *"`pastel-lantern`
  — this one. Local-only, no backend, no account"* — but this *is*
  `firebase0.2`, a backend branch. The whole top of the README describes the
  wrong branch, not one wrong sentence.
- **The 185KB file and the empty stray file are both confirmed** —
  `Standardizing Draft Board Rankings.md` is tracked at 185,260 bytes;
  `antigravity chat` is tracked and currently 0 bytes (someone already
  emptied it without removing it from git). Both real, as stated.
- **CLAUDE.md itself is stale against the exact code E2 is about, and the
  architecture document doesn't flag it even though it flags CLAUDE.md's
  general staleness elsewhere implicitly.** CLAUDE.md's "Boards, authors and
  seasons" section states: *"`startSeason()` archives the outgoing season and
  gives each author a fresh, EMPTY board."* The actual code
  (`src/utils/boardRegistry.js:312-342`) does the opposite, by explicit,
  reasoned design: *"It creates NO boards: ... who is scouting this year is a
  decision, not something to infer from who scouted last year."* So there are
  three disagreeing sources on this one behavior: `SPEC.md` §5 ("each author
  gets a fresh, empty board"), `CLAUDE.md` (claims this is already true), and
  the actual code plus its own code comment (deliberately not true, with a
  stated rationale). E2 treats this as a simple absence to fill in; it is
  actually a reversal of a previously reasoned decision, and the architecture
  document doesn't surface or rebut that reasoning — it just cites SPEC.md as
  dispositive, which per the brief it is, but the tension with the prior
  design intent is worth one sentence rather than silence.

## 6. Effort estimates

- **Phase A (0.5 day): reasonable.** All four root causes are one- or
  two-line fixes with an obvious shape; I independently verified each
  diagnosis and location.
- **Phase B (2 days): optimistic, mainly because of §3b and §5's I9 gap.**
  As scoped (B1-B6) it reads as a clean, bounded piece of work, but B3
  (`boardView`) has to additionally absorb hidden/edit filtering that
  currently lives in `applyProspects` (not mentioned in B3's description) or
  the gate regresses visible behavior the day it ships. B6 doesn't scope
  removal/deletion semantics for `inPools` (§3c). Call it **2.5-3 days**.
- **Phase C (1 day): plausible, and better-supported than it first looks.**
  The diff-size numbers are real measurements, not guesses (§4), and the
  document correctly narrows C1's scope to the pieces Phase B doesn't already
  subsume (compareTiers, boardEpoch, popstate, showUnranked) — I checked that
  the playerId-preservation half of a29b6e9 is *already* present on
  `firebase0.2` independently, so it's correctly left out of C1's list rather
  than missed. 1 day is tight for a hand-port into a hook this central
  (`useDraftState` is called out in `BUGS.md` itself as "the app's most
  complex hook"), but the scope is genuinely narrower than the raw diff
  stats suggest. **1-1.5 days** is more honest; not a large miss either way.
- **Phase D (2-3 days): no opinion beyond the stated range** — I didn't find
  evidence it's mis-sized, and splitting a file this entangled rarely goes
  faster than planned.
- **Phase E (2 days): E1 and E2 check out as scoped** (confirmed: zero rules
  reference season status; confirmed: `startSeason` creates no boards). E3's
  "a Firestore client cannot list subcollections" claim I did not
  independently verify against the Firestore SDK docs — it matches how the
  adapter is written (no subcollection-listing call anywhere in
  `firebaseAdapter.js`) but I'm taking the SDK limitation itself on the
  document's word.
- **Total: call it 8-9 days rather than 7.5-8.5**, almost entirely from
  Phase B's undercounted scope, not from any phase being wrong in kind.

## 7. What I could not determine

- `npm run test:rules` (122 tests) — not run. Needs the JVM emulator, which
  the task brief itself warns degrades under sustained use; out of the time
  budgeted for this pass. A1-A4 and the domain-model findings above don't
  depend on it, but Phase E's rules-touching claims (E1, A3) are read-only
  verifications here, not re-run against the emulator.
- The actual October bug reports (23 Oct, 28 Oct) — I have only the
  document's summary of them, not the original reports, browser session, or
  Firestore state at the time. §2 above is as far as I could push verification
  without that.
- Phase F's "1,768 document reads, measured" figure — plausible given
  `tests/unit/readBudget.test.js` exists and measures exactly this kind of
  thing for a smaller scenario (15 collections opened, confirmed by running
  the suite), but I did not reproduce the specific 1,768 number myself.
