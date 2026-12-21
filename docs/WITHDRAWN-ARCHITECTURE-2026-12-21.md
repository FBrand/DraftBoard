> # WITHDRAWN — 21 December 2026
>
> Superseded by `ARCHITECTURE-2026-12.md`. Kept because the audit trail is
> worth more than the document: it was reviewed twice and found to have four
> load-bearing errors, and the record of what they were is useful.
>
> - It **struck the scoped listener** — the one read lever the codebase was
>   built for — quoting a 30 September figure it did not re-derive, while
>   repurposing `inPools`, the field that exists to serve it.
> - Its central mechanism was **circular**: §2.2 depends on a redefinition of
>   "entry" that §2.1 makes silently.
> - **Phase B replaced `resolveBoardPlayers`, which Phase C introduces** —
>   breaking its own ordering guarantee by blending two branches.
> - **`cast()` mandates a resident registry**, which is the cost Phase F
>   deferred; B and F are one decision and it split them.
>
> Plus an invariant contradicted by its own storage table, a scheduled
> three-hour ticket that quietly reversed a reasoned implementation comment,
> and estimates ~30% under their own line items.
# DraftBoard — architecture and implementation plan

**21 December 2026.** Written against `firebase0.2` at `b839f1c`, with
`master`/`pastel-lantern` at `a29b6e9` as the other live line of work.

This supersedes nothing. `docs/SPEC.md` remains the requirements and is not
revisable here; `docs/REBUILD-PLAN.md` is frozen by instruction and is not
touched. This document states the architecture the app should have, why, and
what it costs to get there.

Every claim about current behaviour below was checked against the branch. Where
something is inferred rather than verified it says so.

---

## 1. The problem this document exists to solve

Three separate bug reports — the Draft Board showing Consensus rankings
(23 Oct), the 2027 season producing a blank board (28 Oct), and the scouting
reorder not surviving a reload (still open) — have one cause.

**The app has no single authoritative representation of a player.** It has four,
and they disagree:

| Representation | Keyed by | Written by |
|---|---|---|
| `players/{id}` | opaque permanent id | the registry |
| `seasons/{s}/prospects/{key}` | `aboutKey` — derived from name+position+school | `addProspect` |
| `boards/{b}/entries/{docId}` | `playerId` **or a name-derived key** | `writeEntries` |
| the derived pool | — | `castFromEntries`, `applyProspects`, `unionOfFiles` |

Verified against the branch — but see the audit correction below on what they do and do not explain:

- `addProspect` writes a prospect document and **does not mint a
  `players/{id}` record** (`prospects.js`).
- `entryDocId` returns `entry.playerId || identityKey(entry.name, entry.position)`
  (`boardEntries.js`) — so ranking a player who has no registry record files his
  placement under a **name-derived string**.
- `readEntries` then calls `byId(playerId)` with that string, finds nothing, and
  the player resolves to a name at best and is dropped at worst.
- `inPools` — the field that expresses "which seasons' casts is this player in"
  — is **written by the seeder and read by nothing**.

**Audited 21 Dec — one claim above was an overreach and is corrected here.**
"This is the mechanism behind all three reports" was asserted without a
reproduction. It is demonstrated for the 2027 blank board, traced independently
with no masking path. It is NOT demonstrated for the other two: an independent
repro found `useBoardRankings.js:164` calling `resolveAll(...)` with the default
`create: true`, which mints and attaches a player id to a freshly-added prospect
*before* `ScoutingView` writes his entry — so `entryDocId`'s name-key fallback is
dead code in the simple single-session case.

That does not rescue the model; it relocates the defect and makes it worse. A
read path that mints registry records is a larger violation of **I9** than the
`draftPlayer` example this document cites, and it is on the path every board load
takes. It is now **A5** in Phase A.

`SPEC.md` §4 already settles the correct model in one sentence: *"A player added
this way arrives unranked and is otherwise an ordinary player."* The
implementation makes him a second-class record instead. **This is not a new
design. It is the specified design, unimplemented.**

---

## 2. Domain model

### 2.1 Entities

**Player** — a person. One record, `players/{id}`, with an opaque permanent id.
Holds only **facts**: name, position, school, aliases, hidden, and the
league-entry facts (`draftYear`, `draftRound`, `draftPick`, `team`, `isUdfa`,
athletic-matrix scores). A fact is true whoever is looking.

There is no other representation of a person anywhere in the system. A player
added in the app, a player read from a rankings file, and a roster veteran are
the same kind of thing and differ only in how they arrived.

**Cast** — who is available to rank in a season. A *derived set*:
`players where inPools contains seasonId`. Not a stored collection, not derived
from placements.

**Board** — one analyst's view of one season's cast. `boards/{id}`, carrying
`slug`, `label`, `authorId`, `ownerId`, `seasonId`, `visibility`.

**Placement** — where one board puts one player.
`boards/{boardId}/entries/{playerId}`, carrying `round`, `tier`, `withinGroup`,
`tag`. **The document id is the player id. Always. No fallback.**

**Opinion** — a placement plus a tag. Per board; three analysts may disagree.

**Remark** — a strength, weakness or note. A *person's*, not a board's:
`evaluations/{playerId}/remarks/{authorId}`. Already correct.

**Chart** — a depth chart for a stage.
`seasons/{s}/charts/{stage}/scopes/{whose}/rows`. Already correct.

**Draft** — `draft_state/{seasonId}` for turn-tracking plus the pick facts on
each player record. One writer, the lead. Already correct in shape.

### 2.2 The two derivations that must stay separate

This is the 23 October finding, formalised.

```
cast(seasonId)        = players where inPools ∋ seasonId
placements(boardId)   = boards/{boardId}/entries
boardView(board)      = cast(board.seasonId) ⟕ placements(board.id)
```

A left join. Every player in the cast appears on every board; one the board has
not placed appears **unranked**, with a null rank, not the worst rank.

`castFromEntries` is wrong by construction: it derives the cast *from*
placements, so a board with no placements has no cast — which is precisely the
blank 2027 board. The cast comes from the registry. It cannot come from
anywhere else, because a board that has placed nobody still has a full cast.

### 2.3 Prospect integration

Adding a player is **one operation with two effects**:

1. mint `players/{id}` if no existing record matches the identity;
2. add the season to that record's `inPools`.

`seasons/{s}/prospects/{key}` keeps only **provenance** — who added him and
when — or is removed entirely. It stops being a player store. The `edits` and
`hidden` collections stay as they are: they are statements *about* a file
player, not alternative records of one.

---

## 3. Invariants

Numbered so tests and review can cite them.

| | Invariant | Enforced by |
|---|---|---|
| **I1** | Every reference to **a person** is a `players/{id}`. No document id or field that identifies a person is derived from a name. | `entryDocId` with no fallback; a test that greps for `identityKey` in id positions |
| **I1a** | A statement *about* a file player — an override or a hide — may stay keyed by `aboutKey`, because it is about an identity the file supplies and not about a record we own. | — |
| **I2** | The cast is derived from the registry, never from placements. | `cast(seasonId)` is the only producer |
| **I3** | "Not loaded" is distinguishable from "empty" at every layer, and only a caller that has been *answered* may decide anything. | `store.shared()` returns null; adapters throw rather than returning `{}` |
| **I4** | A write that may not be published is this person's own work (`mine`), never a refusal. | `canWrite` in the store |
| **I5** | Refused work is never merged into a read. | the refused map, read by nothing |
| **I6** | Seeding lives only in a seeder or a storage adapter. | review; `src/` greps clean |
| **I7** | A season lifecycle operation leaves the old valid state or the new one, never a mixture. | batched writes; server-side deletion |
| **I8** | No presentation decisions in the data layer; no data manipulation in the presentation layer. | module boundaries below |
| **I9** | Name matching happens once, at import, and never on a read path. | `resolveAll` callers audited; `create: false` everywhere but import |

I1 and I2 are the two that the three open bugs violate. I9 is stated in
`CLAUDE.md` already and is violated by `draftPlayer`.

---

## 4. Layers

The 29 October audit found neither branch has a clean separation. The target:

```
presentation    React components. Display, interaction, transient UI state.
                Receives a view model; derives nothing from storage.

application     View-model builders and orchestration. Chooses the season and
                board, assembles boardView, coordinates workflows.

domain          Pure functions over the model. Identity, cast derivation,
                ranking, tiers, season and board rules. No React, no storage.

persistence     The layered store and its adapters. Reads and writes records.
                No UI decisions, no domain rules.
```

### 4.1 Module map

| Layer | Modules |
|---|---|
| presentation | `components/*`, except the reconciliation currently inside `ScoutingView` and `CenterBoard` |
| application | `hooks/useDraftState`, `hooks/useBoardRankings`, a new `app/boardView.js`, a new `app/seasonNavigation.js` |
| domain | `utils/boardRanking`, `utils/nameMatcher`, a new `domain/cast.js`, a new `domain/playerIdentity.js`, the season rules currently in `boardRegistry` |
| persistence | `data/store`, `data/storeAdapter`, `data/localAdapter`, `data/firebaseAdapter`, `data/repository`, `data/boardEntries`, `data/prospectStore`, `data/depthChartStore`, `data/draftStore` |

### 4.2 The three extractions that matter

**`boardRegistry` splits three ways.** It currently mixes persistence, season
and board rules, sorting, cleanup, and *viewed-season navigation state* — which
is application state that happens to be stored. Split into
`data/seasonStore` (records), `domain/seasons` (rules), and
`app/seasonNavigation` (what you are looking at).

**`App.jsx` stops orchestrating.** `resolveBoardPlayers(players, boardSlug)`
belongs in `app/boardView.js`, which returns a finished view model.

**`ScoutingView` stops reconciling.** Identity resolution and entry indexing
move to the application layer; the component receives players with placements
already joined.

---

## 5. Storage addresses

Unchanged except where marked. Short field names per `data/fieldNames.js`.

```
players/{playerId}                                   facts + inPools
authors/{uid}                                        expert-only: carries email
author_names/{uid}                                   world-readable: name only
email2author/{email}                                 the invite
seasons/{seasonId}                                   year, status
seasons/{s}/setup/{marker}                           "already initialised"
seasons/{s}/stages/{base}                            remaining stage blobs
seasons/{s}/prospects/{playerId}          CHANGED    provenance, keyed by player id
seasons/{s}/prospect_edits/{aboutKey}                override on a file player
seasons/{s}/prospect_hidden/{aboutKey}               hide marker
seasons/{s}/charts/{stage}/scopes/{whose}/rows       depth chart rows
seasons/{s}/charts/{stage}/scopes/{whose}/bands      reserve, cuts, meta, stamp
boards/{boardId}                                     board record
boards/{boardId}/entries/{playerId}       CHANGED    placement, id is ALWAYS a player id
evaluations/{playerId}/remarks/{authorId}            remarks
draft_state/{seasonId}                               turn-tracking + lead
```

Two changes, both narrowing: a prospect is keyed by the player it is about, and
an entry's id is never a name-derived string.

`prospect_edits` and `prospect_hidden` stay `aboutKey`-keyed, which as first
written contradicted I1 two sections earlier. I1 is now scoped to identifying a
PERSON; these identify a row in a file we do not own. See I1a.

---

## 6. Implementation plan

Ordered so that each phase is independently shippable and verifiable, and so
nothing later rests on something unverified.

### Phase A — stop the bleeding (half a day)

Four confirmed defects, none architectural, all cheap.

**A1. `storeAdapter.load()` retry poisoning.** `read.add(path)` executes before
the `await`, so a transient failure suppresses retries for the life of the page.
The repository gets this right (`if (!adapter.readFailed?.(collection))`); the
adapter I wrote does not. Move the add after a successful read, keyed on
`store.readiness(path).failed`. *15 min, 1 test.*

**A2. Picks mint shared registry records.** `useDraftState:538,593` call
`resolvePlayer` without `create: false`. Violates I9. The pick path must resolve
only; an unmatched name is a player the app has not been told about. *1 h.*

**A3. `claimLead` blocks revoked-lead takeover.** The rules permit it (tested);
the app refuses. Add the `ownerRevoked` branch to the app's guard so the two
agree. *1 h.*

**A5. A read path mints registry records.** `useBoardRankings.js:164` resolves
unmatched names with the default `create: true`, on every board load. Violates
I9 more broadly than A2 does. Found by the audit, not by me. *1 h.*

**A4. `readAll` hides corruption.** Returning `{}` on bad JSON makes "corrupt"
indistinguishable from "empty" — I3. Throw, let the store mark the read failed,
let the app say so. Audit callers for the new throw. *2.5 h.*

Plus hygiene: the false README claim about network calls, the 185 KB chat log
and `antigravity chat` in the repo root. *30 min.*

**Gate:** 745 unit + 122 rules still green; a corrupt key produces a visible
error rather than an empty board.

### Phase B — the player model (2 days)

This is the root, and it closes three reported bugs at once.

**B1. `addProspect` mints a player.** One operation: resolve-or-create a
`players/{id}`, then add the season to `inPools`. The prospect document becomes
provenance keyed by that id. *4 h.*

**B2. `cast(seasonId)` in `domain/cast.js`.** Derived from the registry via
`inPools`. The one producer of a season's available players. *2 h.*

**B2a. `cast()` honours hides and edits.** `applyProspects` currently drops
hidden players and applies overrides on the way through; a cast derived from
`inPools` does neither, so **hidden players reappear the moment Phase B ships**.
The filter and the override application move into `domain/cast.js` with the
derivation. Unscoped in the first draft of this plan, and the reason Phase B's
estimate was wrong. *4 h.*

**B3. `boardView(board)` in `app/boardView.js`.** The left join: cast, with
placements overlaid, unplaced players unranked. Replaces `castFromEntries` and
`resolveBoardPlayers`. *4 h.*

**B4. Remove the `identityKey` fallback from `entryDocId`.** I1. Requires B1,
because until a prospect has a player id there is nothing else to key on. *1 h.*

**B5. Migration for existing name-keyed entries.** Entries already written under
`name|position` must resolve back to registry records — this is what `a29b6e9`
does on master, and it is the part of that commit worth porting verbatim.
Read-side resolution, no rewrite pass: convert on next write. *4 h.*

**B6. `inPools` gains readers and writers in the app.** Currently seeder-only.
Season rollover, prospect addition and import all maintain it. *3 h.*

**Gate, stated as the 2027 repro:** roll over to a new season, create a board,
add three players, rank two. The board shows three players, two placed, one
unranked, and survives a reload. This is the 28 October report as an automated
test.

### Phase C — ranking correctness (1 day)

**C1. Port the remainder of `a29b6e9`.** With B in place, what is left is the
`compareTiers` null-tier ordering, the `boardEpoch` subscription for
re-derivation without reload, the `popstate` dispatch in `useUrlParam.set`, and
`showUnranked` on `CenterBoard`. Its three new test files (`boardPlayers`,
`workflowRepro`, the `boardRanking` additions) come across as-is.

**Not a cherry-pick.** All 13 files it touches have diverged: `useDraftState`
by 309 lines, `App.jsx` by 116, `boardEntries` by 103. Three files are absent on
`firebase0.2` and drop in clean. Budget a hand-port. *1 day.*

**Gate:** the scouting-reorder-after-reload test passes, and board switching
cannot leak another board's placements.

### Phase D — layering (2–3 days)

**D1.** Split `boardRegistry` into `data/seasonStore`, `domain/seasons`,
`app/seasonNavigation`. *1 day.*
**D2.** Move orchestration out of `App.jsx` into `app/boardView`. *4 h.*
**D3.** Move reconciliation out of `ScoutingView`. *4 h.*
**D4.** Domain tests without React; presentation tests against prepared view
models. *4 h.*

**Gate:** no module in `data/` imports from `components/`; no component calls
`resolveAll`, `readEntries` or `byId` directly.

### Phase E — authority and lifecycle (2 days)

**E1. Archived-season immutability in the rules.** Zero rules currently
reference a season's status; enforcement is app-only. Needs a `get()` on the
season per write, so scope it to the collections where it matters. *4 h.*

**E2. `startSeason` creates a board per author**, as `SPEC.md` §5 requires.
Verified absent today. *3 h.*

**E3. Atomic season lifecycle.** `scrapSeason` and `startSeason` are sequential
awaits. Batch what can be batched; accept that complete deletion needs
server-side help, because **a Firestore client cannot list subcollections** and
therefore cannot discover which chart scopes exist. *1 day for the batching;
the Cloud Function is its own piece.*

### Phase F — the read budget (unscheduled)

A cold load costs **1,768 document reads** — measured, not estimated — against
50,000/day, so roughly 28 cold loads a day for the whole operation. Two levers
remain, both already specified: the relay (one subscriber for the audience) and
a durable delta (the watermark kept *with* its documents). Registry-by-reference
is struck: the season genuinely needs 720 of 720 player records, because a
completed draft puts a fact on 626 of them.

Needs a host. Not code-bound.

---

## 7. Verification strategy

What has repeatedly failed here is tests passing over broken code, so the
strategy is specific.

- **Unit tests do not render.** Two defects this cycle were invisible to 751
  passing tests: a temporal dead zone that rendered a blank page, and a literal
  NUL byte that meant nothing in flight was ever displayed. Every phase gate
  above is a *browser* assertion or a *measurement*, not a unit count.
- **Measure writes, not document counts.** The app rewrote 30 player documents
  per boot behind an identical document count.
- **Assert on content, not on quantity.** A count passed on words a previous run
  had written.
- **Fingerprint the seed.** `scripts/snapshot-fingerprint.mjs` caught a
  two-document regression in a 161 KB artifact that nothing rendered.
- **Fixtures must match the seeded data.** Two browser tests fail today because
  they expect an unfinished draft and the snapshot carries the completed 2026
  one.

---

## 8. Effort summary

| Phase | Work | Effort |
|---|---|---|
| A | Five confirmed defects + hygiene | **0.75 day** |
| B | The player model | **2.5–3 days** |
| C | Ranking correctness (port `a29b6e9`) | **1 day** |
| D | Layering | **2–3 days** |
| E | Authority and lifecycle | **2 days** |
| **Total** | | **8–9 days** |
| F | Relay and delta | unscheduled, needs a host |

Phases A, B and C are the ones that close reported bugs. D and E are structural
and can wait without a user-visible cost.

---

## 9. What this does not cover

- **The branch merge.** `firebase0.2` has the rebuilt data layer;
  `master`/`pastel-lantern` has the working ranking fix and is what `gh-pages`
  deploys. This plan assumes `firebase0.2` is the line that continues and that
  `a29b6e9` is ported onto it. That is a decision, not a conclusion.
- **Phase 7 of `REBUILD-PLAN.md`** — permission topology beyond E1.
- **IndexedDB.** Proposed on 12 October for transactional local persistence. The
  atomicity it would buy is real; this plan addresses lifecycle atomicity
  without it, and the migration is a separate question.
- **Virtualisation.** A thousand cards is the rendering cost; `BUGS.md` records
  it as unstarted.
- **`docs/STORAGE.md` (15 Sep) and `docs/FIREBASE.md` (22 Sep)** both predate the
  entire rebuild and have not been read against current code. Treat as stale
  until checked.
