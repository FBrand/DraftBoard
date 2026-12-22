# DraftBoard — architecture and implementation plan

**Revision 2, 22 December 2026.** Written against `firebase0.2` at `73b21e6`.

Revision 1 (21 Dec) stated a domain model and phases for a ten-expert
collaborative app **without a concurrency model**. That was the larger omission:
the lead drafter was built reasoning that "two experts picking into the same
document would overwrite each other mid-round", and the concept was never
generalised to the eight other places it applies. §3 is new and most of the plan
follows from it.

Revision 0 is `WITHDRAWN-ARCHITECTURE-2026-12-21.md`, with its four load-bearing
errors listed there.

### Provenance

- **Verified** — checked against the branch, file:line given.
- **Measured** — produced by running something, named.
- **Reported** — from conversations outside this repo. The October bug reports
  are this class; they appear in neither `BUGS.md` (which ends 1 October) nor
  `docs/`. Treated as real and as unverifiable here.
- **Decided** — a product decision taken in session, not derived from code.

`docs/SPEC.md` is the requirements. §5 is changed by decision in §3.4 and marked;
nothing else here revises it. `docs/REBUILD-PLAN.md` is frozen by instruction.

### Decisions

| | |
|---|---|
| Branch | `firebase0.2` supersedes `master`, conditional on porting `a29b6e9` and clearing the three browser failures |
| Viewers | A **published JSON snapshot**, not a hosted relay. Zero Firestore reads for the audience, nothing to host |
| Shared writables | Get a **maintainer** — consensus board, official charts, live draft: one claim mechanism |
| Seasons | **Global current** (what the show is in) plus **per-author active** (where each expert works). Entering a season creates it if absent; first in wins |
| Board freeze | A board freezes when its **owner switches season or is deactivated** |
| Global current season | Set by **any expert**, confirmed and stamped |

---

## 1. The player defect

**Verified.** Four representations of a player, disagreeing:

| Representation | Keyed by | file:line |
|---|---|---|
| `players/{id}` | opaque permanent id | — |
| `seasons/{s}/prospects/{key}` | `aboutKey` (name+position+school) | `prospects.js:175-188` |
| `boards/{b}/entries/{docId}` | `playerId` **or a name-derived key** | `boardEntries.js:103-105` |
| the derived pool | — | `boardPool.js`, `useBoardRankings.js` |

`addProspect` never mints a `players/{id}`. `entryDocId` is
`entry.playerId || identityKey(...)`. `inPools` (`fieldNames.js:107`) is written
by the seeder and **read by nothing** in `src/`.

**What it explains.** The 2027 blank board, traced with no masking path. **Not**
the other two reports: `useBoardRankings.js:164` calls `resolveAll(...)` with the
default `create: true`, minting a player id for a fresh prospect *before*
`ScoutingView` writes his entry — so the name-key fallback is dead code in the
single-session case. That read path minting records is its own defect (A5).

`SPEC.md` §4 settles the model: *"A player added this way arrives unranked and is
otherwise an ordinary player."* Not a new design — the specified one,
unimplemented.

---

## 2. Domain model

### 2.1 A change of meaning, declared

**Today an entry means board membership.** `CLAUDE.md`: *"A board's pool comes
from its entries, never from a file: one document per player."* An unplaced
player has an entry with a null round. So `castFromEntries` is **correct** under
the current model — not wrong by construction.

**This document changes the model.** Membership moves to `inPools`; an entry
becomes a **placement** and nothing else. Everything in §2.3 follows from that
change rather than proving it.

Why: membership-in-entries costs 328 documents to say "available but unplaced",
and makes the cast a property of one board rather than of the season.

### 2.2 Entities

**Player** — `players/{id}`, opaque permanent id, facts only, including
`inPools`. One representation; there is no other.

**Cast** — derived: `players where inPools ∋ seasonId`.

**Placement** — `boards/{boardId}/entries/{playerId}`. The id is a player id,
always.

**Board** — one analyst's view of one season's cast. Consensus has no author.
Carries whether it is frozen (§3.4).

**Remark**, **Chart**, **Draft** — unchanged, already correct.

### 2.3 The derivation

```
cast(seasonId)      = players where inPools ∋ seasonId   (hidden dropped, overrides applied)
placements(boardId) = boards/{boardId}/entries
boardView(board)    = cast(board.seasonId) ⟕ placements(board.id)
```

Unplaced is **unranked** — null rank, not the worst rank.

`cast()` must do what `applyProspects` does today: **drop hidden players and
apply overrides**. A cast from `inPools` alone does neither, so hidden players
reappear the moment this lands.

### 2.4 `inPools` serves one purpose that looks like two

`inPools` was built (`stampPools.js`) to **scope a Firestore listener** to one
season, because the registry is *watched*, not read, and a listener bills its
initial snapshot per document. It is also cast membership. Same question.

**Measured** (`readBudgetDocuments.test.js`): 328 of 720 players.

**And the two are inseparable.** `repository.query` filters the in-memory copy;
`array-contains` is a local predicate (`repository.js:489`). A client-side
`cast()` therefore needs all 720 documents resident. Only a scoped listener makes
328 real.

---

## 3. Concurrency and the season model

**New in revision 2.** The app has ~10 authenticated experts writing one
Firestore project and, before this section, no stated model of what happens when
two act at once or whether anyone finds out.

### 3.1 Three strategies, named

All three already exist in the code, invented locally and never generalised:

- **Exclusion** — one writer at a time. Board ownership; the lead.
- **Partition** — nobody shares a document. Remarks keyed by author; charts by
  scope.
- **Convergence** — concurrent writes agree by construction. Prospects keyed by
  identity; merge writes that name their fields.

**Every shared mutable thing declares one.** Prefer exclusion: ten people who
know each other do not need optimistic merge machinery, and the mechanism is
built and tested.

### 3.2 Inventory

| Shared thing | Strategy | Standing |
|---|---|---|
| Remarks | partition (by author) | **Sound** |
| Prospects | convergence (identity key) | **Sound** |
| Personal boards, personal charts | exclusion (ownership) | **Sound** |
| Live draft | exclusion (the lead) | **Sound** |
| **Consensus board** | **none** — shared by design | Two analysts place one player in different tiers; last write wins per document. `withinGroup` midpoints interleave in an order nobody chose → **maintainer** |
| **Official charts** | attribution only | The who/when stamp records who overwrote whom; it prevents nothing → **maintainer** |
| **Player registry** | **none** | `setFacts` reads a record and writes it **whole**, so a rename and a fact correction on one player lose one of them. Widest exposure in the app → **convergence** |
| **Seasons** | **none** | Generated ids, so no natural collision → **convergence by year key** |

Two absences underneath: **nobody is told anything** (seasons, authors, invites,
most charts, prospects and remarks are not followed — only boards, players, draft
state, FA rows and the active board's entries are), and **no document carries a
revision**, so a lost update is undetectable rather than merely unprevented.

### 3.3 One maintainer primitive

The lead drafter is claim/release on a field — `o: null → self`, released back,
never handed to a third party, with a carve-out so a revoked holder's work is
recoverable. It is built, enforced in the rules, and covered by 122 rules tests.

**Consensus and official charts take the same mechanism.** One primitive, three
users. What each maintainer holds:

| | Holder may | Everyone else |
|---|---|---|
| Live draft | make picks that reach the database | follows, or works privately |
| Consensus board | place players | reads |
| Official chart (per stage) | publish | reads, adopts, fills gaps |

Unheld means writable by any expert, as today — so nothing regresses when nobody
has claimed.

### 3.4 Seasons: global current, per-author active

**Decided.** Two season pointers, and they are different things:

- **Global current** — the season the *show* is in. What the draft runs in, what
  the published snapshot serves, what the audience sees. Set by **any expert**,
  confirmed and stamped, like an official chart.
- **Per-author active** — the season each expert is working in. His own. He
  switches it deliberately.

**Entering a season creates it if absent.** First expert in creates; the rest
join. Convergence, because a season is keyed by its year.

**A board freezes when its owner switches season or is deactivated.** Switching
away *is* the act of being done with it — nobody has to remember a separate
close, and nobody else can freeze another person's judgement or hold it open.

Consequences, all calls rather than facts:

- **Returning does not unfreeze.** Placements stay frozen; **remarks still
  work**, which is what `editRefusal` already does for `kind: 'evaluation'` on a
  non-current season. "What he thought then" stays true while what he has since
  learned keeps accumulating.
- **A deactivated expert's boards freeze where they stand**, and stay claimable.
  Claiming unfreezes, because a new owner is actively working it.
- **A season becomes history as a consequence** — nobody active in it, all boards
  frozen — rather than by an act. It may not need a stored state at all.

**This changes `SPEC.md` §5**, which has `startSeason()` archive the outgoing
season and give each author a fresh empty board. Under this model there is no
global rollover: no season is archived out from under anyone, and a board is
created when its owner enters a season. SPEC's per-author rule would also never
create the author-less consensus board.

**What this deletes.** Revision 1 proposed a three-state season
(current/closing/archived) to protect work in flight when a season was frozen
under its owner. That cannot happen here, so the state is not built. The
presence question — *which experts are present at rollover* — never arises.
The concurrent-rollover race becomes unrepresentable.

### 3.5 Awareness

A change nobody is told about is indistinguishable from a change that did not
happen — the shape of every serious bug this project has had.

**Follow what bears a decision**: seasons (a handful of documents; the cost is
nothing against being wrong about which season you are in), and the maintainer
fields. Tell the person when the global season moves or a maintainer changes
hands.

**The cost this model creates, and it is new:** two experts can be in different
seasons and not know it, so "the roster" means different things to each. The
active season must be prominent, and visible *about other people* — reading
Dan's board should show which season it is in without inference. An interface
obligation, discovered on air if it is not designed in.

---

## 4. Invariants

With their exceptions, because revision 0's absolutes were contradicted by its
own later sections.

| | Invariant | Exceptions |
|---|---|---|
| **I1** | No document id identifying **a person** is derived from a name | `prospect_edits`/`prospect_hidden` stay `aboutKey`-keyed — statements about a row in a file we do not own. B5's read-side resolution is a migration path, not a key |
| **I2** | The cast is derived from the registry, never from placements | — |
| **I3** | "Not loaded" is distinguishable from "empty" at every layer | — |
| **I4** | A write that may not be published is `mine`, never a refusal | — |
| **I5** | Refused work is never merged into a **read**. It is read by `refused()`, deliberately | — |
| **I6** | Seeding lives only in a seeder or a storage adapter | Creating a board for an expert entering a season is **not** seeding: one record, one person, triggered by presence |
| **I7** | A lifecycle act never changes the legality of another person's in-flight writes | — |
| **I8** | No presentation decisions in the data layer; no data manipulation in presentation | — |
| **I9** | Name matching happens once, at import, never on a **read** path | `joinKeyFor` (`useBoardRankings.js:61`) derives a name key deliberately — joining analysts' files is not an identity question, and using identity there was a real bug |
| **I10** | Every shared mutable thing declares exclusion, partition or convergence | — |

I7 is new and is what §3.4 exists to satisfy. I9 is a read-path invariant: the
`draftPlayer` defect (A2) is a **write** path minting shared records — real, but
not an I9 violation. Revision 0 filed it wrongly in a table meant to be cited by
tests.

---

## 5. Layers

```
presentation   components; receives a view model, derives nothing from storage
application    view-model builders, orchestration, navigation state
domain         pure functions: identity, cast, ranking, season rules
persistence    store, adapters, repository; no UI decisions, no domain rules
```

**Module map — partial by design.** Naming only what moves. `src/data/` has 23
modules and `src/utils/` ~35; the rest keep their layer.

| Layer | Moves / new |
|---|---|
| domain | new `domain/cast.js`, `domain/playerIdentity.js`, `domain/maintainer.js`; season rules out of `boardRegistry` |
| application | new `app/boardView.js`, `app/seasonNavigation.js` |
| persistence | new `data/seasonStore.js`; **deleted** `boardPool.castFromEntries` |
| presentation | reconciliation out of `ScoutingView`; direct `data/` imports out of `RosterView` (712 lines), `LeadControl`, `SessionUser`, `SyncStatus` |

---

## 6. Storage

Changes from current:

```
seasons/{year}                          CHANGED  keyed by YEAR, not a generated id
seasons/{year}/prospects/{playerId}     CHANGED  provenance, keyed by player id
boards/{boardId}/entries/{playerId}     CHANGED  id is ALWAYS a player id
boards/{boardId}                        + frozen
authors/{uid}                           + activeSeason
settings/show                           NEW      global current season, with who/when
```

`prospect_edits`/`prospect_hidden` stay name-keyed per I1's exception.

---

## 7. Plan

Ordered so nothing depends on a later phase or another branch.

### Phase A — confirmed defects (1 day)

Five, all verified. Items sum to ~6 h; the gate needs the emulator stood up.

**A1. `storeAdapter.load()` retry poisoning.** `read.add(path)` runs before the
`await`, so a transient failure suppresses retries for the page's life. Moving
the add is **not** the fix: two concurrent `load(path)` calls would both pass the
guard and double-read, and `watch()` (`:122`) adds unconditionally and
deliberately. Needs an in-flight promise map, as `repository.ready` has. *2 h.*

**A2. The draft mints shared registry records.** `useDraftState:538,593` resolve
by name with creation on. `player.id` is already on the object (`:522`), so the
resolve is redundant where an id exists. The guard below is `if (id) setFacts`,
and `:509-511` names the case it protects — UnrankedModal's typed-name path — so
`create: false` alone **silently discards that player's pick**. Prefer the id,
resolve without creating as fallback, surface a failure rather than dropping it.
*2 h.*

**A3. `claimLead` blocks revoked-lead takeover.** Rules permit it; the app
refuses. *1 h.*

**A4. `readAll` hides corruption.** Six call sites: `load` (:128), `loadSync`
(:144), three read-modify-write paths (:148, :154, :161), `collections()` (:176).
`loadSync` is synchronous with no failure channel and runs during roster import,
so a throw lands mid-parse. Distinguish `!raw` from a parse failure; give
`loadSync` a non-throwing signal. *4 h — the largest item in A.*

**A5. A read path mints registry records.** `useBoardRankings.js:164`, every
board load. Broader than A2. *1 h.*

Hygiene: the false README network claim; tracked junk (185 KB chat log, 0-byte
`antigravity chat`, `board.png`, `shot-scouting.png`); `CLAUDE.md` test counts
stale by 270. *1 h.*

*Gate:* suites green at their true counts; a corrupt key produces a visible
error; an UnrankedModal pick is recorded or refused, never dropped.

### Phase B — the player model and the scoped read (3 days)

**B1.** `addProspect` resolves-or-creates a `players/{id}` and adds the season to
`inPools`; the prospect document becomes provenance keyed by that id. *4 h.*
**B2.** `domain/cast.js` — from `inPools`, hidden dropped, overrides applied. *6 h.*
**B3.** `app/boardView.js` — the left join; replaces `castFromEntries`. *4 h.*
**B4.** Remove the `identityKey` fallback from `entryDocId`. Needs B1. *1 h.*
**B5.** Read-side resolution of legacy name-keyed entries — the part of
`a29b6e9` worth taking verbatim; convert on next write, no rewrite pass. *4 h.*
**B6.** `inPools` maintained by rollover, prospect addition, import **and the
cold install** (`seed-snapshot.json`). *3 h.*
**B7.** The scoped listener — `array-contains` on `players`, which is what makes
`cast()` 328 resident rather than 720. Needs a query-listener capability on the
adapter and store. Inseparable from B2. *6 h.*

*Gate — the 2027 report as a test:* enter a new season, create a board, add
three players, rank two. Three shown, two placed, one unranked, surviving a
reload. A hidden player stays hidden. **Measured:** resident player documents
drop from 720 to the cast.

### Phase C — port `a29b6e9` (1.5 days)

With B in place: `compareTiers` null-tier ordering, the `boardEpoch`
subscription, `popstate` in `useUrlParam.set`, `showUnranked` on `CenterBoard`.
Its three test files come across as-is.

**Not a cherry-pick, and the risk is wider than the 13 files it touches:**
`git diff --name-only a29b6e9 HEAD -- src/` is **67 files**. Read the other 54
before starting, not during.

*Gate:* the reorder-after-reload test passes; board switching leaks no
placements.

### Phase D — the season model (2.5 days)

**D1.** Seasons keyed by year. Migration: the existing season keeps its id, new
ones use the year; or a one-off rewrite. *4 h.*
**D2.** `authors/{uid}.activeSeason`, replacing per-client `viewedSeason` — his
state, not his browser's, so he resumes on any machine. *4 h.*
**D3.** Enter-a-season: creates it if absent, creates his board if absent.
Replaces rollover entirely. *4 h.*
**D4.** Freeze on switch-away and on deactivation; `isFrozen()` reads the board,
not the season. Rules enforce a frozen board, which is **narrower and cheaper
than archived-season immutability** — a board document the rule already reads,
rather than a `get()` on the season per write. *6 h.*
**D5.** `settings/show` — global current season, any expert, confirmed, stamped.
Followed. *2 h.*

*Gate:* Ryan enters 2027; Dan, working in 2026, is unaffected and his writes
land. Dan then switches; his 2026 board freezes; he can still add remarks to it;
he gets a 2027 board on arrival. Two experts entering 2027 at once produce one
season.

### Phase E — maintainers and registry convergence (2.5 days)

**E1.** Generalise claim/release into `domain/maintainer.js` from the lead's
implementation. *4 h.*
**E2.** Consensus maintainer — rules, store, control. *6 h.*
**E3.** Official-chart maintainer per stage; the existing stamp becomes
attribution *and* arbitration. *6 h.*
**E4.** Registry convergence: `setFacts` writes **field merges**, not whole
records, so a rename and a fact correction coexist. Merge exists in the store and
is unused for facts. *4 h.*

*Gate:* two experts place the same player on consensus — one is refused, visibly,
not silently overwritten. A rename and a fact correction on one player,
concurrently, both survive.

### Phase F — layering (3 days)

D1 `boardRegistry` → `data/seasonStore` + `domain/seasons` + `app/seasonNavigation`.
D2 orchestration out of `App.jsx`. D3 reconciliation out of `ScoutingView`.
D4 `RosterView`'s direct repository access. D5 domain tests without React.

*Gate:* no module in `data/` imports from `components/`; no component imports
`data/` or calls `resolveAll`/`readEntries`/`byId`. Five components violate this
today.

### Phase G — the published snapshot (1 day)

The lead's app writes a JSON blob after each pick to `gh-pages` or any CDN;
viewers poll it. **Zero Firestore reads for the audience.** The expert read lever
is B7, already in B.

---

## 8. Verification

Gates are browser assertions or measurements, never unit counts: two defects this
cycle were invisible to a passing suite — a temporal dead zone that rendered a
blank page, and a literal NUL byte in `store.js` that meant nothing in flight was
ever displayed.

- Measure **writes**, not document counts: the app rewrote 30 player documents
  per boot behind an identical count.
- Assert on **content**: a count once passed on words a previous run had written.
- `scripts/snapshot-fingerprint.mjs` caught a two-document regression in a 161 KB
  artifact nothing rendered.
- Fixtures must match the seeded data: two browser tests fail today expecting an
  unfinished draft when the snapshot carries the completed 2026 one.
- **Concurrency needs two clients.** Nothing in the current suites exercises a
  second writer. The emulator supports it; the gates in D and E require it.

---

## 9. Effort

| Phase | | Effort |
|---|---|---|
| A | five defects + hygiene | 1 day |
| B | player model + scoped read | 3 days |
| C | port `a29b6e9` | 1.5 days |
| D | season model | 2.5 days |
| E | maintainers + registry convergence | 2.5 days |
| F | layering | 3 days |
| G | published snapshot | 1 day |
| **Total** | | **14.5 days** |

Revision 1 said 11.5 and had no concurrency model; D and E are its absence
costed. **A + B + C = 5.5 days is the supersession gate** — after that
`firebase0.2` both works and is better than `master`, which is the condition set
for replacing it.

---

## 10. Related documents

| | Standing |
|---|---|
| `SPEC.md` | Requirements. §5 changed by §3.4; otherwise authoritative |
| `REBUILD-PLAN.md` | Frozen. Phase 2 complete; registry-by-reference struck there is **reinstated** as B7 |
| `ARCHITECTURE.md` | Predates this. Its 626-of-720 header is what revision 0 misread; read with §2.4 |
| `REBUILD-STATUS-2026-09-30.md` | Current for phases 1–6 |
| `CLAUDE.md` | Test counts stale by 270. Data-layer and seeding sections current |
| `STORAGE.md` (15 Sep), `FIREBASE.md` (22 Sep) | Predate the rebuild. Unread against current code |
| `AUDIT-2026-09-28/30`, `FOUNDATIONS`, `PLAN-EVALUATION` | Historical audits |
| `AUDIT-PLAN-2026-12-21.md` | Audit of revision 0 |
| `WITHDRAWN-ARCHITECTURE-2026-12-21.md` | Revision 0, with its errors listed |

## 11. Out of scope

IndexedDB (reported, 12 Oct); virtualisation; permission topology beyond D4 and
E; the 54-file question in C beyond reading it; presence (no signal exists, and
the season model removes the need).
