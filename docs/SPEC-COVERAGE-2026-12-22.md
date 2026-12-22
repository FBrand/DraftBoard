# SPEC coverage — `firebase0.2` @ `6b21fd9`

**22 December 2026.** `docs/SPEC.md` read clause by clause against the code.

Every plan so far has been **bug-driven**: revisions 0–3 start from the October
reports and the audits, with SPEC consulted only to arbitrate. That is why §12.1
(position override), §12.4 (FA zones) and §8's merge candidacy were absent from
all four — they are not bugs anyone reported, they are requirements nobody
mapped. This table is the other starting point, and the plan should hang off it.

**Status key.** **Met** — implemented, checked. **Partial** — present but
incomplete or divergent. **Absent** — nothing implements it. **Contradicted** —
the code does something the clause forbids. **Unchecked** — I did not verify;
listed so the gap in the audit is visible rather than silent.

**Two of my own suspicions were disproved by checking**, which is why nothing
here is asserted from memory: the four tags are all present including injury
concern, and both position tables exist and are editable.

---

## §2 The stages

| Clause | Status | Evidence |
|---|---|---|
| FA laid out exactly like the Roster | Met | `DepthChartGrid` shared |
| FA starts from last season's closing roster | Met | `carryRosterFrom` |
| FA answers "who in camp" and "who makes the 53" | **Absent** | No projection distinct from the camp squad |
| **FA zones = projected 53 + cuts + a single reserve pool** | Partial | **No IR in FA to remove.** `__ir__` is a drop-target identifier; every branch at `FreeAgencyView.jsx:91-100` writes `next.reserve`, and `faState.js:3` documents FA as `{positionConfig, depthChart, reserve, cuts}` — word-boundary search for `ir`/`injured` finds nothing. Residue is the projected 53 only |
| FA is not a signings tracker or budget tool | Met | — |
| Scouting built ground-up, not a comparison view | Met | — |
| Collapsible list grouped by position/school/round | Met | — |
| Desktop vs phone layout order | Unchecked | — |
| Filter to players somebody else evaluated and you have not | **Absent** | `TAG_FILTERS` (`ScoutingView.jsx:31-40`) is All, the four tags, Untagged, Unranked — nothing about other authors' evaluations. Unplanned work; now Phase G |
| Reorder by dragging, on board and list | Met | — |
| Typing a rank moves the player; no two share a rank | Met | 26 tests in `boardRanking.test.js` |
| Draft: normal hides gone, collapses an empty **tier** | Partial | `CLAUDE.md` flags normal-view filtering as historically incomplete |
| Expert sets picks per round, not calculated | Met | `DEFAULT_ROUND_SIZES`, editable |
| UDFA stays shut until the draft is done | Met | `draftPhase` |
| **UDFA: signed or rookie-minicamp invited to any team** | Met | `UnrankedModal.jsx:305` — "Minicamp Invite", submits `INV`. My grep was case-sensitive against a capital M, and `BUGS.md:703` already recorded the button from my own probe |
| Roster: 53 / PS / IR / cuts, drag to move | Met | — |
| Dropping on IR marks injured, no activate button | Met | — |
| Fill from earlier stages, only ever adds | Met | `syncFromStages` |
| Anyone with no place goes to cuts | Met | — |
| Colours: veteran/pick/UDFA/FA arrival | Met | `formatName.js:7-35` `colorForSuffix`, used by `PlayerCard.jsx:69` and the chart slots |

## §3 Players, boards and opinions

| Clause | Status | Evidence |
|---|---|---|
| Facts global; not measurements, not contracts | Met | — |
| **Position: global base + per-board override** | Partial | Works in Scouting only. The Draft move (`useDraftState.js:906`) and the card outside Scouting (`ScoutingControls.jsx:408`) rename the global record; the Draft shows the record position; the seeder drops per-board positions |
| Board holds tier, within-tier, tag, and its position reading | Partial | Held (`fieldNames.js:114`); not shown by the Draft |
| Remarks per person, attached to the season written in | Met | `evaluations/{playerId}/remarks/{authorId}`, doc shaped `{seasonId: {s,w,n}}` |
| Two players may share a name if position or school differs | Met | `nameMatcher` |
| Unranked shown `???`, not worst | Met | `rankBoard` returns null |
| Every board carries every player | **At risk** | True today via entries. The `inPools` membership move came from revision 2/3's domain-model section, which no longer exists — if that move is revived, `cast()` must preserve this |
| Total/position rank derived from where he sits | Met | `boardRanking` |
| Matrix scores global, link configurable | Met | `athleticMatrix`, `appLinks` |
| **Four tags: like, avoid, monitor, injury concern** | **Met** | All four in `playerTags.js`. I expected three; I was wrong |
| A star in a file is the like tag | Met | `seedFavourites` lineage |
| Card opens outside Scouting, secondary click / long press | Met | — |
| Card works in FA and Roster | Met | — |
| **Remarks group Kind → Author → Year** | Met | `ScoutingControls.jsx:103-117`, three levels. SPEC §3 and **§12.7** both say this — the user rewrote §3 directly, so there is no stale sentence left. §12.7 adds the point the code must honour: *"The card transposes; the store does not change"* |
| Facts with no value stay hidden | Met | — |
| Read-only outside Scouting, one pencil unlocks | Met | — |

## §4 Adding players

| Clause | Status | Evidence |
|---|---|---|
| Bulk form, Tab/Enter flow, CSV in the same shape | Met | `AddProspectsModal` |
| Verification step; nothing written until submitted | Met | — |
| Collisions block submit, offer the existing card | Met | — |
| Position free text + dropdown, one required | Unchecked | — |
| **An added player is an ordinary player** | **Contradicted** | `addProspect` mints no `players/{id}`; he is a prospect record keyed by name. Plan §1 |

## §5 Seasons / §12.3

| Clause | Status | Evidence |
|---|---|---|
| Per-expert working season | **Absent** | `viewedSeason` is per-**client** localStorage, not per author |
| First expert into a new season creates it globally | **Absent** | `startSeason` creates on a local check; generated ids allow duplicates |
| Others keep working where they are | **Contradicted** | `startSeason` archives the outgoing season for everyone |
| A board is created for an expert when he switches in | **Absent** | `startSeason` creates no boards (deliberately, per its comment) |
| **Rollover creates the consensus board** | **Absent** | Decided 22 Dec; nothing creates it |
| **Rollback per expert; global when the last rolls back** | **Absent** | Decided 22 Dec. `scrapSeason` (`boardRegistry.js:374`) is global and immediate |
| Archived boards freeze placements, not evaluations | Partial | `editRefusal` allows `kind: 'evaluation'`; enforcement is client-side only — **zero rules reference a season's status** |

## §6 Multiple experts

| Clause | Status | Evidence |
|---|---|---|
| Section applies only with a backend | Partial | `isLive()` is the seam; maintainer UI not yet gated |
| Invitation-based sign-in; deactivation keeps the person | Met | `email2author`, 122 rules tests |
| Owned / orphaned / shared boards | Met | Rules, measured both directions |
| Deactivation releases; reactivation takes back the unclaimed | Met | `ownerRevoked` carve-out |
| Per-board visibility, default expert | Met | For boards |
| Every stage personal + one official | Met | Scopes + `official` |
| Official records who set it and when | Met | `writeStamp` |
| Take official; displaced go to the cut panel | Partial | Works; **loses IR status** — displaced land in `cuts` |
| **Fill gaps: leftmost player for an unfilled position first** | **Absent** | `officialVersion.js:199-204` iterates index-aligned, with no leftmost-for-an-unfilled-position rule |
| No version of your own ⇒ you see official, read-only | Met | Fallback + `OfficialBar` |
| Lead claims/releases; only his picks reach the database | **Partial** | Claim/release and rules met. **Enforcement is not: any expert can write `players`**, and `draftPlayer` mints records |
| Following is the default; working alone is chosen | **Absent (the decision)** | Write-routing exists, the *choice* does not: `privatePick` is `{ mine: !iAmLead(seasonId()) }` (`useDraftState.js:156`) — derived from lead-holding, never chosen. "Partial" was generous; E2 builds the decision from nothing |
| Your own draft starts where the followed one got to | **Absent** | Verified round 1 — nothing seeds a private draft from the followed state; `privatePick` routes writes but carries no starting point |
| Undo: lead-only, most recent only, repeatable | **Absent** | `undoAction` is one step, in React state, not lead-gated |
| Swap at a pick | **Absent** | Verified round 1 — no `swapPick`/`replacePick` path exists; correcting an early pick requires undoing forward of it |
| Reset says how many players it will clear | Partial | `removeDraft` clears; no count shown |
| A player already in a roster stays when his pick is undone | Met | By omission — additive sync never removes |
| Roster built from own draft **unless following official** | Partial | Built from own; no following-official branch |
| Personal roster visibility, same as a board | **Absent** | Charts carry no visibility field |
| Changes reach other screens without reloading | Partial | Boards, players, draft state and **both charts** followed — `rosterState.js:86-87` mirrors `faState.js:39-40`. Only **seasons** are not. (Reviewer's #8 corrects revision 3's "most charts" here) |
| Remarks do not stream; opening a card shows current | Met | `openEvaluations` |

## §7 Data in and out

| Clause | Status | Evidence |
|---|---|---|
| Single-stage data in/out as CSV | Met | — |
| Remarks travel in the player's row, `+ − •` | Met | `evaluations_kc_2026.csv` format |
| Depth-chart exports have no gaps in a section | Unchecked | — |
| Whole session exported/restored as one JSON file | Met | `appSession.js` |
| An expert's import is a proposal, reviewed first | Met | — |

## §8 Positions

| Clause | Status | Evidence |
|---|---|---|
| **Two tables, both global and editable** | **Met** | `positionTaxonomy.js` — `getCompatible`/`setCompatible`, `getGroups`/`setGroups`. I expected one missing; I was wrong, and the Reviewer's audit calls the module absent when it is not |
| Compatibility governs placement | Met | — |
| **Compatibility governs merge candidacy** | Partial | Exists: `prospects.js:159` returns `kind:'similar'` from `findCompatibleIndex`; `AddProspectsModal.jsx:151,245,332` blocks submit until a person resolves it; `playerRegistry.js:517` `merge(keepId, mergeId)`. **Gap: `merge()` has no UI caller** — reachable only from a console |
| A merge is a proposal an expert confirms; never automatic | Met | `prospects.js:158-166`; its comment names the seven real duplicate pairs it was built for |
| Judged against the **base** position, never a board override | Unchecked | Plan phase B |
| A field neither side declares is not a difference | Met | `nameMatcher`, documented |

## §9 Everywhere

| Clause | Status | Evidence |
|---|---|---|
| Phone down to a narrow screen | Partial | `BUGS.md`: draft/UDFA are a 2160px canvas at phone width; tap targets under 28px |
| Any view linkable, returns as it was | Met | `useUrlParam` |
| Work survives closing the browser | Met | localStorage; `db_own_*` for own layers |
| A failed save is visible, never silent, work not lost | **Contradicted on the shared build** | See "Added since the table was built"; plan phase P |
| Help button | Met | `HelpModal` |
| Undo in every stage, steps back through that stage | Partial | Per-stage undo exists; the draft's is one step |
| Clearing and scrapping sit outside undo and warn first | Partial | Warnings exist; scrap has no count |

## §12 Addendum

| Clause | Status |
|---|---|
| 12.0 Backend swappable, one option none | Partial — `isLive()` exists; authority is Firestore-only |
| 12.1 Base position + per-board override | Partial — Scouting only, see §3 |
| 12.2 Accounts unless local | Met |
| 12.3 Rollover creates a board per author | **Absent** |
| 12.4 FA is the extended offseason roster | Partial — no IR present after all; the projected 53 is absent |
| 12.5 Compatibility defines merges | Partial — proposal flow exists; `merge()` unreachable from the UI; base-position qualification waits on 12.1 |
| 12.6 Undo is not global; warn first | Partial |

---

## Summary

**Absent or contradicted, grouped by what they share:**

1. **The player model** — added players are not ordinary players. Position
   override works in Scouting only. Merge candidacy: the
   proposal flow exists and works; only `merge()`'s UI caller is missing.
2. **The season model** — per-expert seasons, create-on-entry, consensus
   creation, per-expert rollback. Nothing implemented; `startSeason` does the
   opposite.
3. **The draft's collaborative half** — follow/independent, lead-only undo,
   swap-at-pick, and lead exclusivity being *enforced* rather than requested.
4. **FA's shape** — no projected 53 (there is no IR in FA to remove).
5. **Smaller, specific** — fill-gaps ordering; chart visibility; reset counts;
   a UI caller for `merge()`.

**Withdrawn after checking:** minicamp invites, the merge proposal flow, both
position tables, and the remarks grouping. Four rows I marked Absent or
Contradicted that the code implements — every one of them a grep for SPEC's
vocabulary against code that uses its own. The `Absent` column is the
unreliable one; `Met` rows needed positive evidence to earn the mark.

## Added since the table was built

| Clause | Status | Evidence |
|---|---|---|
| §6 shared boards and official written only by whoever holds the role (`6300ea2`) | **Absent** | Plan phase M |
| §8 line-up matrix (offense, defense), groups folded in | **Absent** | `COVERS` is fixed and read-only; groups are a separate field. Plan phase G |
| §6 admins | **Absent** | Plan phase J |
| §5 a scrapped season is hidden and can be started again | **Absent** | `scrapSeason` deletes. Plan phase D |
| §6 private boards hidden | Partial | Entries follow visibility; the board document is `allow read: if true`. Plan phase J |
| §9 a failed save is visible (shared build) | **Contradicted** | A refused write raises nothing and shows as saved; merges replace documents. Plan phase P |
| §5 a new season works as its own year | **Contradicted** | `DRAFT_YEAR = 2026` is stamped on picks and imports. Plan phase Q |

## Defects that map to no SPEC clause

This table's virtue is that only SPEC earns scope. Inverted, that is a hole: a
verified defect SPEC does not describe falls straight through, and four did —
all scheduled in revision 3, all absent from revisions 4-5 until the Reviewer
caught it. They are Phase I of the plan.

| Defect | Evidence |
|---|---|
| `storeAdapter.load()` retry poisoning | `read.add(path)` runs before the await, so a failed load is never retried |
| `claimLead` blocks a revoked holder's takeover | Verified in revision 3's audit |
| `readAll` masks corruption as emptiness | Returns `{}` on bad JSON, six call sites (`localAdapter.js:128,144,148,154,161,176`) |
| Registry convergence | `setFacts` writes whole records (`playerRegistry.js:393-410`), so a concurrent rename and fact correction lose one |
| Concurrency model, both maintainer primitives | Carried from revision 3, unaddressed since |

**Verified absent by module read** (round 1, no longer merely asserted):
`viewedSeason` is per-client localStorage (`boardRegistry.js:139,154-166`); no
rule anywhere references a season's status (the only `status` hit in
`firestore.rules` is a comment about expert status); any expert may write player
facts (`firestore.rules:318-321`, `allow write: if isExpert()` with no further
condition — so lead exclusivity genuinely is not enforced); no FA 53 projection
(`faState.js:171`); undo is one snapshot in React state, lost on reload
(`useDraftState.js:135`); swap-at-a-pick; own-draft-from-followed; fill-gaps
ordering (`officialVersion.js:199-204` iterates index-aligned); chart visibility
(`visibility: 'v'` is in `boardFields`, `fieldNames.js:170`; `depthChartStore`
has none).

**Unchecked and therefore unknown:** desktop/phone layout order, position
free-text/dropdown behaviour, depth-chart export gaps.

