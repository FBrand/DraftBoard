# SPEC coverage — `firebase0.2` @ `6b21fd9`

**Rows that were not Met were re-read on 25 December.** The summary below the
tables is the 22 December picture.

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
| FA answers "who in camp" and "who makes the 53" | Met | 53 column and reserve: `DepthChartGrid.jsx:186-205` |
| **FA zones = projected 53 + cuts + a single reserve pool** | Met | 53, reserve and cuts, no IR: `DepthChartGrid.jsx:186-205` |
| FA is not a signings tracker or budget tool | Met | — |
| Scouting built ground-up, not a comparison view | Met | — |
| Collapsible list grouped by position/school/round | Met | — |
| Desktop vs phone layout order | Met | Narrow drops ranking and side panel, unmatched goes inline: `useScoutingLayout.js:55-62`, `ScoutingView.jsx:838` |
| Filter to players you have not yet ranked (the clause was changed in `2a01a76`) | Met | The Unranked filter: `ScoutingView.jsx:36-45` |
| Reorder by dragging, on board and list | Met | — |
| Typing a rank moves the player; no two share a rank | Met | 26 tests in `boardRanking.test.js` |
| Draft: normal hides gone, collapses an empty **tier** | Met | `gridLayout` in `utils/grouping.js`, tested in `gridLayout.test.js` |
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
| **Position: global base + per-board override** | Met | Every surface writes the board's entry and shows it (plan B); `tests/fast/boardPlacements.spec.js` |
| Board holds tier, within-tier, tag, and its position reading | Met | The Draft shows them since 22 Dec (plan C) |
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
| Position free text + dropdown, one required | Partial | Roster and free agency forms: met (`UnrankedModal.jsx`, `PlayerReview.jsx`). Add Players has the text field only, with suggestions (`PositionInput.jsx`); SPEC wording proposed to the user |
| **An added player is an ordinary player** | Met | `addProspect` mints a record since 22 Dec (plan A) |

## §5 Seasons / §12.3

| Clause | Status | Evidence |
|---|---|---|
| Per-expert working season | Met | `authors.w`, plan D |
| First expert into a new season creates it globally | Met | Seasons keyed by year |
| Others keep working where they are | Met | Nothing is archived |
| A board is created for an expert when he switches in | Met | `enterSeason` |
| **Rollover creates the consensus board** | Met | One per season, fixed id |
| **Rollback per expert; global when the last rolls back** | Met | `tests/shared/zz_seasonTwoExperts.spec.js` |
| Archived boards freeze placements, not evaluations | Met once the rules are deployed | `isFrozen`, `boardOpen()` in the rules |

## §6 Multiple experts

| Clause | Status | Evidence |
|---|---|---|
| Section applies only with a backend | Met | Role controls hide without a shared store: `MaintainerControl.jsx`, `LeadControl.jsx` |
| Invitation-based sign-in; deactivation keeps the person | Met | `email2author`, 122 rules tests |
| Owned / orphaned / shared boards | Met | Rules, measured both directions |
| Deactivation releases; reactivation takes back the unclaimed | Met | `ownerRevoked` carve-out |
| Per-board visibility, default expert | Met | For boards |
| Every stage personal + one official | Met | Scopes + `official` |
| Official records who set it and when | Met | `writeStamp` |
| Take official; displaced go to the cut panel | Met | `adoptOfficial` in `officialVersion.js`; a player you have on IR stays on IR (`around`, plan F) |
| **Fill gaps: leftmost player for an unfilled position first** | Met | `officialVersion.js:209` |
| No version of your own ⇒ you see official, read-only | Met | Fallback + `OfficialBar` |
| Lead claims/releases; only his picks reach the database | Met | Setting a pick needs the lead: `firestore.rules:432` (`match /players`) |
| Following is the default; working alone is chosen | Met | `useDraftState.js:609` `setIndependent` |
| Your own draft starts where the followed one got to | Met | `useDraftState.js:609`: seeded from the picks on screen |
| Undo: lead-only, most recent only, repeatable | Met | `useDraftState.js:569` `undoDraft`, gated by `editable()` |
| Swap at a pick | Met | `useDraftState.js:482` `swapPick`; `tests/fast/swapPick.spec.js` |
| Reset says how many players it will clear | Met | `DraftView.jsx:217` |
| A player already in a roster stays when his pick is undone | Met | By omission — additive sync never removes |
| Roster built from own draft **unless following official** | Met | Built from the draft on screen, which is your own or the followed one: `rosterSync.js:36` |
| Personal roster visibility, same as a board | Met | `firestore.rules` `chart_access` and `shownTo`; `ChartSelector.jsx`; `tests/shared/chartSelector.spec.js` |
| Changes reach other screens without reloading | Met | Seasons and the show pointer too: `seasons.js:47` `followShow` |
| Remarks do not stream; opening a card shows current | Met | `openEvaluations` |

## §7 Data in and out

| Clause | Status | Evidence |
|---|---|---|
| Single-stage data in/out as CSV | Met | — |
| Remarks travel in the player's row, `+ − •` | Met | `evaluations_kc_2026.csv` format |
| Depth-chart exports have no gaps in a section | Met | One line per player, none for an empty spot: `rosterList.js:37-57` |
| Whole session exported/restored as one JSON file | Met | `appSession.js` |
| An expert's import is a proposal, reviewed first | Met | — |

## §8 Positions

| Clause | Status | Evidence |
|---|---|---|
| **Two tables, both global and editable** | Met once the rule is deployed | Stored in `settings/app` since 22 Dec (plan Q); the live project needs the `settings` rule |
| Compatibility governs placement | Met | — |
| **Compatibility governs merge candidacy** | Met | Merge on the card: `ScoutingControls.jsx:524` |
| A merge is a proposal an expert confirms; never automatic | Met | `prospects.js:158-166`; its comment names the seven real duplicate pairs it was built for |
| Judged against the **base** position, never a board override | Met | Draft picks and signings go by player id first (plan B) |
| A field neither side declares is not a difference | Met | `nameMatcher`, documented |

## §9 Everywhere

| Clause | Status | Evidence |
|---|---|---|
| Phone down to a narrow screen | Met | Draft and UDFA zoom on a phone (`BoardZoom.jsx`); steppers and tabs 28px |
| Any view linkable, returns as it was | Met | `useUrlParam` |
| Work survives closing the browser | Met | localStorage; `db_own_*` for own layers |
| A failed save is visible, never silent, work not lost | Met | `useStoreNotices.js`, `SyncStatus.jsx`; unreadable data: `readStored.js` |
| Help button | Met | `HelpModal` |
| Undo in every stage, steps back through that stage | Met | Draft: `useDraftState.js:569` steps back pick by pick |
| Clearing and scrapping sit outside undo and warn first | Met | Rollback says what is wiped before it runs: `SeasonModal.jsx:216-222` |

## §12 Addendum

| Clause | Status |
|---|---|
| 12.0 Backend swappable, one option none | Met: local, memory and Firebase behind one adapter (`data/backend.js`). Other backends are parked |
| 12.1 Base position + per-board override | Met — see §3 |
| 12.2 Accounts unless local | Met |
| 12.3 Rollover creates a board per author | Superseded | SPEC §5: you get your own board when you move in, `seasons.js:164` |
| 12.4 FA is the extended offseason roster | Met | See §2 |
| 12.5 Compatibility defines merges | Met | `ScoutingControls.jsx:524` |
| 12.6 Undo is not global; warn first | Met: `SeasonModal.jsx:216-222`, `DraftView.jsx:217` |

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
| §6 shared boards and official written only by whoever holds the role (`6300ea2`) | Met | `firestore.rules:93` `holdsRole`, `:152` `mayWriteBoard` |
| §8 line-up matrix (offense, defense), groups folded in | Partial | `positionTaxonomy.js:181-215`: the matrix drives placement |
| §6 admins | Met | `firestore.rules:70` `isAdmin` |
| §5 a scrapped season is hidden and can be started again | Met | plan D |
| §6 private boards hidden | Met | `firestore.rules:300`; one list query per allowed kind |
| §9 a failed save is visible (shared build) | Met | Fixed 22 Dec (plan P); `tests/rules/writePath.test.js` |
| §5 a new season works as its own year | Met | Fixed 22 Dec (plan Q); `tests/fast/seasonYear.spec.js` |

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

**Unchecked and therefore unknown** (22 December; all re-read since): desktop/phone layout order, position
free-text/dropdown behaviour, depth-chart export gaps.

