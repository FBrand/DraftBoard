# DraftBoard — architecture and implementation plan

**21 December 2026.** Written against `firebase0.2` at `cc08848`.

Replaces `WITHDRAWN-ARCHITECTURE-2026-12-21.md`, which was reviewed twice and
found to rest on a circular argument, to strike the one read lever the codebase
was built for, and to order its phases across two branches. Those errors are
recorded there rather than quietly dropped.

### Provenance of claims

Three classes, marked throughout:

- **Verified** — checked against the branch at the file:line given.
- **Measured** — produced by running something; the test or command is named.
- **Reported** — from conversations outside this repo, pasted into the session.
  The October bug reports are this class. They appear nowhere in `BUGS.md`,
  which ends 1 October, and nowhere in `docs/`. Treated as real and as
  unverifiable here.

`docs/SPEC.md` is the requirements. One clause of it changes by decision below
and is marked; nothing else here revises it. `docs/REBUILD-PLAN.md` is frozen by
instruction and untouched.

### Decisions taken before writing

| | Decision |
|---|---|
| **Branch** | `firebase0.2` supersedes `master`, conditional on porting `a29b6e9` and clearing the three browser failures. Until then master is what `gh-pages` deploys and what works. |
| **Viewers** | A **published snapshot**, not a hosted relay. The lead's app writes a JSON blob after each pick; viewers poll it. Zero Firestore reads for the audience, no process to host. |
| **Board creation** | **Presence creates boards.** Rollover creates the consensus board plus one per expert present; login creates a personal board for the current season if that expert has none. This overrides `SPEC.md` §5. |

---

## 1. The defect

**Verified.** Four things represent a player and they disagree:

| Representation | Keyed by | file:line |
|---|---|---|
| `players/{id}` | opaque permanent id | — |
| `seasons/{s}/prospects/{key}` | `aboutKey` (name+position+school) | `prospects.js:175-188` |
| `boards/{b}/entries/{docId}` | `playerId` **or a name-derived key** | `boardEntries.js:103-105` |
| the derived pool | — | `boardPool.js`, `useBoardRankings.js` |

- `addProspect` writes a prospect document and **never mints a `players/{id}`**.
- `entryDocId` is `entry.playerId || identityKey(entry.name, entry.position)`.
- `inPools` (`fieldNames.js:107`) is written by `scripts/seed/stampPools.js` and
  **read by nothing in `src/`**.

**What this does and does not explain.** The 2027 blank board is traced to it
with no masking path. The other two reports are **not**: an independent repro
found `useBoardRankings.js:164` calling `resolveAll(...)` with the default
`create: true`, which mints and attaches a player id to a freshly-added prospect
*before* `ScoutingView` writes his entry — so the name-key fallback is dead code
in the single-session case. That read path minting registry records is itself a
defect (A5), and a broader one than the write path at `useDraftState:538`.

`SPEC.md` §4 settles the model: *"A player added this way arrives unranked and is
otherwise an ordinary player."* The implementation makes him a second-class
record. **Not a new design — the specified one, unimplemented.**

---

## 2. Domain model

### 2.1 A change of meaning, stated as one

**Today an entry means board membership.** `CLAUDE.md`: *"A board's pool
therefore comes from its entries, never from a file: one document per player."*
An unplaced player has an entry with a null round. So a board with no entries
genuinely has no pool, and `castFromEntries` is **not** wrong under the current
design — it is correct for a model where membership lives in entries.

**This document changes that model.** Membership moves to `inPools` on the player;
an entry becomes a **placement** and nothing else. That is the change, declared,
and everything in §2.2 follows from it rather than proving it.

Why change it: membership-in-entries means a board must materialise an entry per
player to express "he is available but unplaced" — 328 documents to say nothing —
and it makes the cast a property of one board rather than of the season. Both
reports that *are* traced to the model come from that.

### 2.2 Entities

**Player** — a person. `players/{id}`, opaque permanent id. Holds facts only:
name, position, school, aliases, hidden, league-entry facts, matrix scores,
`inPools`. One representation; there is no other anywhere.

**Cast** — who is available to rank in a season. Derived:
`players where inPools ∋ seasonId`.

**Placement** — `boards/{boardId}/entries/{playerId}`, carrying `round`, `tier`,
`withinGroup`, `tag`. The id is a player id, always.

**Board** — one analyst's view of one season's cast. Consensus has no author.

**Remark**, **Chart**, **Draft** — unchanged and already correct.

### 2.3 The derivation

```
cast(seasonId)      = players where inPools ∋ seasonId
placements(boardId) = boards/{boardId}/entries
boardView(board)    = cast(board.seasonId) ⟕ placements(board.id)
```

A left join. Unplaced is **unranked** — null rank, not the worst rank.

`cast()` must also apply what `applyProspects` currently does on the way through:
**drop hidden players and apply overrides**. A cast derived from `inPools` does
neither, so hidden players reappear the moment this lands. This is the regression
the first draft would have shipped.

### 2.4 `inPools` serves two purposes, and they are the same purpose

This is the piece the withdrawn draft threw away.

`inPools` was built (`stampPools.js`) to **scope a Firestore listener** to one
season — `where('i', 'array-contains', seasonId)` — because the registry is
*watched*, not read, and a listener bills its initial snapshot per document. It
is also exactly the field that expresses cast membership. Same field, same
question: *which seasons is this player part of?*

**Measured** (`tests/unit/readBudgetDocuments.test.js`): the marker covers
**328 of 720** players — "a strict subset, which is the whole point."

The withdrawn draft struck scoped listening as saving nothing, quoting a figure
it did not re-derive. That figure answered a different question: whether the
season *touches* 720 records over its whole life, which it does, because a
completed draft puts a fact on 626. What the board view needs **resident** is the
cast — 328 — with a player card fetching one record on demand.

**Consequence the withdrawn draft missed:** `repository.query` filters the
in-memory copy and `array-contains` is a local predicate (`repository.js:489`).
So a client-side `cast()` requires all 720 documents resident, and only a
*scoped listener* makes the 328 real. **B and F are one piece of work.**

---

## 3. Invariants

Stated with their exceptions, because the first draft's absolutes were
contradicted by its own later sections.

| | Invariant | Exceptions |
|---|---|---|
| **I1** | No document id that identifies **a person** is derived from a name. | `prospect_edits`/`prospect_hidden` stay `aboutKey`-keyed: they are statements about a row in a file we do not own. B5's read-side resolution of legacy entries is a migration path, not a key. |
| **I2** | The cast is derived from the registry, never from placements. | — |
| **I3** | "Not loaded" is distinguishable from "empty" at every layer. | — |
| **I4** | A write that may not be published is `mine`, never a refusal. | — |
| **I5** | Refused work is never merged into a **read**. It is read by `refused()`, deliberately. | — |
| **I6** | Seeding lives only in a seeder or a storage adapter. | Creating a board for a signed-in expert is **not** seeding: it writes one record for one person, triggered by presence, not by an empty store. |
| **I7** | A season lifecycle operation leaves the old valid state or the new one. | Complete deletion needs server-side help: a client cannot list subcollections. |
| **I8** | No presentation decisions in the data layer; no data manipulation in presentation. | — |
| **I9** | Name matching happens once, at import, and never on a **read** path. | `joinKeyFor` (`useBoardRankings.js:61`) derives a name key on purpose — joining analysts' files is a different question from identity, and using identity there was a real bug. See `CLAUDE.md`. |

I9 is a read-path invariant. The `draftPlayer` defect (A2) is a **write** path
minting shared records — a real defect, but not an I9 violation. The first draft
filed it wrongly in a table built to be cited by tests.

---

## 4. Layers

```
presentation   components; receives a view model, derives nothing from storage
application    view-model builders, orchestration, navigation state
domain         pure functions: identity, cast, ranking, season rules
persistence    store, adapters, repository; no UI decisions, no domain rules
```

### 4.1 Module map — partial, by design

Naming only what moves or is newly placed. `src/data/` has 23 modules and
`src/utils/` ~35; the rest keep their current layer.

| Layer | Moves / new |
|---|---|
| domain | **new** `domain/cast.js`, `domain/playerIdentity.js`; season rules out of `boardRegistry` |
| application | **new** `app/boardView.js`, `app/seasonNavigation.js` (viewed-season state out of `boardRegistry`) |
| persistence | **new** `data/seasonStore.js`; **deleted** `boardPool.castFromEntries` |
| presentation | reconciliation out of `ScoutingView`; direct `data/` imports out of `RosterView`, `LeadControl`, `SessionUser`, `SyncStatus` |

`boardPool.js` holds `castFromEntries`, which §2.3 deletes. `RosterView` is
712 lines with direct repository access and is in scope for D.

---

## 5. Storage

Two changes from current, both narrowing:

```
seasons/{s}/prospects/{playerId}        CHANGED  provenance, keyed by player id
boards/{boardId}/entries/{playerId}     CHANGED  id is ALWAYS a player id
```

Everything else unchanged. `prospect_edits/{aboutKey}` and
`prospect_hidden/{aboutKey}` stay name-keyed per I1's exception.

---

## 6. Plan

Ordered so nothing depends on a later phase or another branch.

### Phase A — confirmed defects (1 day)

All five verified at file:line. Billed at 1 day, not 0.5: the items sum to ~6 h
and the gate needs the emulator stood up, which is not free.

**A1. `storeAdapter.load()` retry poisoning.** `read.add(path)` executes before
the `await`, so a transient failure suppresses retries for the page's life. The
fix is **not** simply moving the add: two concurrent `load(path)` calls would
then both pass the guard and double-read, and `watch()` (`:122`) adds
unconditionally and deliberately — "a pushed document vanished the first time
anything called `load()`". Needs an in-flight promise map, as `repository.ready`
already has. *2 h.*

**A2. The draft mints shared registry records.** `useDraftState:538,593` resolve
by name with creation on. `player.id` is already on the object (used at `:522`),
so the resolve is redundant where an id exists. The guard below is
`if (id) setFacts(...)`, and `:509-511` names the case it protects —
UnrankedModal's typed-name-with-no-id path — so `create: false` alone **silently
discards that player's pick**. Prefer the id, resolve without creating as a
fallback, and surface a failure rather than dropping it. *2 h.*

**A3. `claimLead` blocks revoked-lead takeover.** The rules permit it (tested);
the app refuses. Add the `ownerRevoked` branch so the two agree. *1 h.*

**A4. `readAll` hides corruption.** Returning `{}` on bad JSON makes corrupt
indistinguishable from empty. Six call sites: `load` (:128), `loadSync` (:144),
three read-modify-write paths (:148, :154, :161), `collections()` (:176).
`loadSync` is synchronous with no failure channel and runs during roster import,
so a throw lands mid-parse. Distinguish `!raw` (legitimately empty) from a parse
failure, and give `loadSync` a non-throwing signal. *4 h — the largest item in A.*

**A5. A read path mints registry records.** `useBoardRankings.js:164` resolves
unmatched names with `create: true`, on every board load. Broader than A2.
*1 h.*

Hygiene: the false README network claim; tracked junk in the repo root — the
185 KB chat log, the 0-byte `antigravity chat`, `board.png` (198 KB),
`shot-scouting.png` (45 KB). `CLAUDE.md`'s test counts are stale by 270.
*1 h.*

*Gate:* unit and rules suites green — current true counts, not the document's;
a corrupt key produces a visible error; an UnrankedModal pick is recorded or
refused, never dropped.

### Phase B — the player model and the scoped read (3 days)

**B1.** `addProspect` resolves-or-creates a `players/{id}` and adds the season to
`inPools`. The prospect document becomes provenance keyed by that id. *4 h.*

**B2.** `domain/cast.js` — `cast(seasonId)` from `inPools`, **with hidden
dropped and overrides applied**. *6 h.*

**B3.** `app/boardView.js` — the left join. Replaces `castFromEntries`. Does not
mention `resolveBoardPlayers`, which does not exist on this branch. *4 h.*

**B4.** Remove the `identityKey` fallback from `entryDocId`. Requires B1. *1 h.*

**B5.** Read-side resolution of legacy name-keyed entries back to registry
records — the part of `a29b6e9` worth taking verbatim. Convert on next write; no
rewrite pass. *4 h.*

**B6.** `inPools` maintained by the app: rollover, prospect addition, import —
**and the cold install**, which `seed-snapshot.json` covers today and B6's first
draft omitted. *3 h.*

**B7. The scoped listener.** `where('i', 'array-contains', seasonId)` on
`players`, which is what makes `cast()` 328 documents rather than 720 resident.
Needs a query-listener capability on the adapter and the store. Inseparable from
B2: without it, `cast()` is a client-side scan of the whole registry. *6 h.*

*Gate — the 2027 report as a test:* roll over, create a board, add three
players, rank two. Three shown, two placed, one unranked, surviving a reload.
Plus: a hidden player stays hidden. Plus: **measured** resident player documents
drop from 720 to the season's cast.

### Phase C — port `a29b6e9` (1.5 days)

With B in place what remains is `compareTiers`' null-tier ordering, the
`boardEpoch` subscription, `popstate` in `useUrlParam.set`, and `showUnranked` on
`CenterBoard`. Its three new test files come across as-is.

**Not a cherry-pick, and the risk is wider than the 13 files it touches:**
`git diff --name-only a29b6e9 HEAD -- src/` is **67 files**. The question is
whether the fix leans on any of the other 54. Budget a day and a half, and read
the 54 before starting rather than during.

*Gate:* the reorder-after-reload test passes; board switching leaks no
placements.

### Phase D — layering (3 days)

D1 `boardRegistry` → `data/seasonStore` + `domain/seasons` + `app/seasonNavigation`.
D2 orchestration out of `App.jsx`. D3 reconciliation out of `ScoutingView`.
D4 **`RosterView`'s direct repository access** — 712 lines, omitted from the first
draft while its gate demanded it. D5 domain tests without React.

*Gate:* no module in `data/` imports from `components/`; no component imports
`data/` or calls `resolveAll`/`readEntries`/`byId`. Five components violate this
today.

### Phase E — authority and lifecycle (2 days)

**E1.** Archived-season immutability in the rules. **Verified:** zero rules
reference a season's status; enforcement is app-only. *4 h.*

**E2.** Boards created by presence — rollover makes consensus plus one per
expert present; login makes one for the current season if absent. Idempotent, in
the sign-in path beside `ensureAuthorRecord`. **Overrides `SPEC.md` §5**, whose
per-author rule would never create the author-less consensus board. *4 h.*

**E3.** Season lifecycle atomicity as far as a client can reach. *1 day.*

### Phase F — the published snapshot (1 day, folded in)

Not a relay and not hosted. The lead's app writes a JSON blob after each pick to
`gh-pages` or any CDN; viewers poll it. **Zero Firestore reads for the
audience**, no process, no credential.

The read lever for *experts* is B7, already in B. F is only the audience.

---

## 7. Verification

Gates above are browser assertions or measurements. Never a unit count: two
defects this cycle were invisible to a passing suite — a temporal dead zone that
rendered a blank page, and a literal NUL byte in `store.js` that meant nothing in
flight was ever displayed.

- Measure **writes**, not document counts: the app rewrote 30 player documents
  per boot behind an identical count.
- Assert on **content**: a count once passed on words a previous run had written.
- `scripts/snapshot-fingerprint.mjs` caught a two-document regression in a
  161 KB artifact nothing rendered.
- Fixtures must match the seeded data: two browser tests fail today expecting an
  unfinished draft when the snapshot carries the completed 2026 one.

---

## 8. Effort

| Phase | Effort |
|---|---|
| A — five defects + hygiene | 1 day |
| B — player model + scoped read | 3 days |
| C — port `a29b6e9` | 1.5 days |
| D — layering | 3 days |
| E — authority and lifecycle | 2 days |
| F — published snapshot | 1 day |
| **Total** | **11.5 days** |

Higher than the withdrawn draft's 8–9 because that one under-billed its own line
items by ~30%, omitted B2a and B7 entirely, and scoped D to three of the five
modules its gate required.

**A, B and C are the supersession gate** — 5.5 days before `firebase0.2` can
replace `master`.

---

## 9. Related documents

| | Standing |
|---|---|
| `SPEC.md` | Requirements. §5 overridden by E2; otherwise authoritative |
| `REBUILD-PLAN.md` | Frozen by instruction. Phase 2 complete; registry-by-reference struck there is **reinstated** as B7 |
| `ARCHITECTURE.md` | Predates this. Its 626-of-720 header is the figure the withdrawn draft misread; read with §2.4 |
| `REBUILD-STATUS-2026-09-30.md` | Current for phases 1–6; `CLAUDE.md` points at it first |
| `CLAUDE.md` | Test counts stale by 270. Data-layer and seeding sections current |
| `STORAGE.md` (15 Sep), `FIREBASE.md` (22 Sep) | Predate the rebuild. Unread against current code |
| `AUDIT-2026-09-28/30`, `FOUNDATIONS`, `PLAN-EVALUATION` | Historical audits, superseded only where fixed |
| `AUDIT-PLAN-2026-12-21.md` | The audit of the withdrawn draft |

## 10. Out of scope

IndexedDB (proposed 12 Oct, reported); virtualisation; Phase 7 permission
topology beyond E1; the 54-file question in C beyond reading it.
