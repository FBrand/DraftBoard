# Go-live suite: inventory (for review)

Base firebase0.2-upstream 9979f26. Role: V visitor, E expert, O owner/maintainer/lead, A admin. B: S shared, C CSV.
Dev: D desktop, P phone. Source: S§n SPEC, PR/PB/PO/PF/PH = PLAN RESET/BOARD-COPY/OFFICIAL-BUTTON/FILTER/HELP,
R firestore.rules, H in-app help, "?" none found (to report, not to choose). Checks per action: screen, stored,
after reload, and a second person's screen for shared work. "none:" = no realistic second bad path (for the user).

## By hand before going live

- **G3 Sign in**: the Google window itself needs Google's servers, which the suite does not reach. Sign in once by hand. The suite covers the button up to that window and what follows a sign-in.

## Running it
`scripts/full-suite.sh` stops after 8 minutes, which is shorter than this suite: run it in parts. A word
after the config is matched against the whole path, so select with `--project` and `-g` only.

    C="--config playwright.golive.config.js"
    sh scripts/full-suite.sh $C --project shared -g " D[0-9]+[a-d]? "
    sh scripts/full-suite.sh $C --project shared -g "Draft, "
    sh scripts/full-suite.sh $C --project shared -g " M[0-9]+ "
    sh scripts/full-suite.sh $C --project shared -g "boards.spec"
    sh scripts/full-suite.sh $C --project csv --project phone

A red test is a finding about the app.

## Header and everywhere
| id action | role | B | dev | expected, source | happy | bad 1 | bad 2 | tags |
|---|---|---|---|---|---|---|---|---|
| G1 phase tab | all | S C | D P | stage opens, linkable S§9 | tab and address | unknown ?view= | Back/Forward, reload | csv, navigation, phone |
| G2 Help open/topic/close | all | S C | D P | PH, S§9 | screen's topic | unknown ?help= | Escape/outside; phone: under floating button | csv, navigation, phone |
| G3 Sign in | E | S | D P | invited only S§6 | name shown | not invited | popup closed; offline | phone, sign-in |
| G4 Sign out | E | S | D P | asks with unsent changes, F A40 | signed out | unsent: cancel keeps | second tab still open | phone, saving, sign-in |
| G5 Check access again | E | S | D | unconfirmed cannot edit R, permissions | confirms | still offline | withdrawn meanwhile | sign-in, viewer |
| G6a Try again | E V | S | D | failed save visible, work kept S§9 | sends | still offline | reload first | saving |
| G6b Save to a file | E V | S | D | failed save visible, work kept S§9 | file holds the unsent | storage unavailable | double click | saving |
| G6c Discard them | E V | S | D | failed save visible, work kept S§9 | gone | cancel keeps | second tab | saving |
| G7 Reload / season-moved banner, error screen | all | S C | D | text on screen is true | reloads current | with unsent changes | offline reload | navigation, saving |
| G8 Toast dismiss | all | S | D | text on screen is true | closes | a second message while the first shows | the screen changes under it | saving |

## Manage menu
| id action | role | B | dev | expected, source | happy | bad 1 | bad 2 | tags |
|---|---|---|---|---|---|---|---|---|
| M1 Your Name | E | S | D | PLAN-DISPLAY-NAME | second sees it | blank | over 40 chars; offline | saving, sign-in |
| M2 invite | A | S | D P | only admin S§6, R | can sign in | non-admin not offered/refused | bad address; twice | phone, saving, sign-in |
| M3 revoke / reinstate | A | S | D | S§6 deactivation, releases holdings | access ends/returns | own account | target editing right now | saving, sign-in |
| M4 make/remove admin | A | S | D | not themselves S§6 | rights follow | own account | target has window open | saving, sign-in |
| M5 New Consensus Board | E | S | D | first rollover makes it S§5 | one board | not offered if exists | two experts at once | boards, seasons, viewer |
| M6 Data problems | all | C | D | H (USER_GUIDE) | list | hidden when none | broken file | csv, sign-in |
| M7 view another season | all | S C | D P | older read-only S§5 | looked at | edit refused | reload/deep link | chart-rows, seasons |
| M8 work in year / make it the show's | E A V? | S | D | S§5 | follows | non-admin | frozen board stays frozen | saving, seasons, sign-in, viewer |
| M9 roll over | E V | S C | D P | S§5, S§12.3 | season, boards, carry-over | taken/blank year | two experts at once; double click | chart-versions, saving, seasons |
| M10 leave/scrap season | E A V | S C | D | wipes own FA/roster, S§5; R | back a season | cancel | others still in it; show's season | chart-versions, saving, seasons, sign-in |
| M11 backup download | all | S C | D P | whole file S§7 | complete file | data unreadable | offline | backup, saving |
| M12a import own work | all | S C | D P | reviewed first S§7, S§6 admin | restored | cut-off file | same file twice | backup, csv, files |
| M12b a stranger's file | all | S C | D P | reviewed first S§7, S§6 admin | asked first | cancel | newer version | backup, csv |
| M12c old-app file, questions and ticks | all | S C | D P | reviewed first S§7, S§6 admin | as ticked | nothing ticked | cancel | backup, csv, files, viewer |
| M12d admin restores published data, by kind | all | S C | D P | reviewed first S§7, S§6 admin | restored | non-admin | nothing overwritten | backup, sign-in |
| M13a Back up | all | S C | D P | PLAN-BACKUP-WINDOW, PLAN-BACKUP-2026-12-27 | file | backup incomplete | offline | backup, csv |
| M13b Not now | all | S C | D P | PLAN-BACKUP-WINDOW, PLAN-BACKUP-2026-12-27 | reminder goes | reload | second tab | backup, csv |
| M13c Allow permanent storage | all | S C | D P | PLAN-BACKUP-WINDOW, PLAN-BACKUP-2026-12-27 | kept | browser refuses | reload | backup, csv |
| M13d Back to live | all | S C | D P | PLAN-BACKUP-WINDOW, PLAN-BACKUP-2026-12-27 | live data | edit refused while file data | reload | backup |
| M14 Reset Season | E V | S C | D P | own work only, official untouched PR | ticked reset | cancel; nothing ticked | offline; backup incomplete; old season not offered | backup, chart-rows, saving, seasons, udfa, undo |

## Scouting
| id action | role | B | dev | expected, source | happy | bad 1 | bad 2 | tags |
|---|---|---|---|---|---|---|---|---|
| S1 switch board | all | S C | D P | linkable S§9; visibility S§6 | board shown | private board of another | unknown ?board= | boards, navigation, ranking |
| S2 search, filter, group by, collapse | all | S C | D P | S§2, PF | narrows | no match | reload/other board keeps sane | ranking |
| S3 select player, card prev/next | all | S C | D P | S§3 | card | ends of list | removed meanwhile | csv, navigation, phone, player-card, ranking |
| S4 drag rank/tier/round/unranked | O V own | S C | D P | ranks unique S§2 | kept | read-only board | old season; offline; drop outside | chart-drag, chart-rows, csv, draft, phone, ranking, viewer |
| S5 card numbers, total rank | O V own | S C | D | S§2, S§3 | updates | text/negative/huge | double edit by two tabs | player-card, ranking, udfa |
| S6 tags | O V own | S C | D P | four tags S§3 | toggle | read-only | reload right after | chart-drag, csv, phone, player-card, ranking, viewer |
| S7 remarks add/remove | E V | S C | D P | own voice, season S§3, S§5, S§12.7 | shown under author | blank | cannot remove another's; offline | csv, player-card, ranking, viewer |
| S8 edit name/position/school | E V | S C | D | base position S§8, S§11 | renamed everywhere | blank name | viewer's correction stays local and hides no later shared data | boards, csv, player-card, ranking, viewer |
| S9 facts | E V | S C | D | S§3; show picks are lead's R | kept | out of range | viewer's correction stays local and hides no later shared data | csv, player-card, settings, viewer |
| S10 merge duplicate | E V | S C | D | confirmed, never alone S§8 | one player | with himself | viewer's correction stays local and hides no later shared data | draft-lead, merge |
| S11 clear card / remove / restore | E V | S C | D | R no hard delete | gone and back | cancel | viewer's correction stays local and hides no later shared data | merge, ranking, undo |
| S12 add players, rows | O V own | S C | D P | verify step S§4 | added | no name | collision blocks; cancel writes nothing | add-players |
| S13 add players, CSV/template | O V own | S C | D | S§4 | reviewed, added | wrong/cut-off file | same file twice; namesakes | add-players, boards, csv, files, phone |
| S14 undo | O V own | S C | D P | S§9 | step back | nothing to undo | after board switch; after another's change | csv, ranking, undo, viewer |
| S15 New Board | E V | S C | D P | PB | made | blank/no file/bad file | double click; cancel; offline | boards, files |
| S16 Copy this board | E V | S C | D | PB | own copy | cancel | source private; old season not offered | boards, csv, ranking, viewer |
| S17 Delete this board | O | S C | D | own only, confirm PR | gone | cancel | not offered on others'; offline | boards, viewer |
| S18 Rename | O V own | S C | D | S§6 | renamed | blank | not offered on others'; cancel | boards |
| S19 claim/release board | E | S | D | S§6, R | moves | held by another | two claim at once | boards |
| S20 shared board role | E A | S | D | S§6 one writer | moves | two at once | release another's: admin only | boards, chart-versions |
| S21 export CSV | all | S C | D | S§7 | matches board | nobody ranked | name starting "="; remarks unreadable | boards, files, viewer |
| S22 Reset Scouting | E V | S C | D | PR | one empty board | cancel | no own board: not offered; offline | boards, ranking, undo |
| S23a Team | E V | S C | D P | S§2, S§8, S§12.5 | applied and kept | nonsense/empty/duplicate | cancel; reload | csv, settings, undo, viewer |
| S23b App team | E V | S C | D P | S§2, S§8, S§12.5 | applied and kept | nonsense/empty/duplicate | cancel; reload | settings, sign-in |
| S23c Picks per round | E V | S C | D P | S§2, S§8, S§12.5 | applied and kept | nonsense/empty/duplicate | cancel; reload | settings |
| S23d Who can fill whose slot | E V | S C | D P | S§2, S§8, S§12.5 | applied and kept | nonsense/empty/duplicate | cancel; reload | settings |
| S23e Line-up: tick, add, remove a name | E V | S C | D P | S§2, S§8, S§12.5 | applied and kept | nonsense/empty/duplicate | cancel; reload | settings |
| S23f Positional value | E V | S C | D P | S§2, S§8, S§12.5 | applied and kept | nonsense/empty/duplicate | cancel; reload | settings |
| S23g Draft board columns | E V | S C | D P | S§2, S§8, S§12.5 | applied and kept | nonsense/empty/duplicate | cancel; reload | settings |
| S23h Matrix link | E V | S C | D P | S§2, S§8, S§12.5 | applied and kept | nonsense/empty/duplicate | cancel; reload | settings |
| S23i each reset to default | E V | S C | D P | S§2, S§8, S§12.5 | applied and kept | nonsense/empty/duplicate | cancel; reload | settings, undo |

## Draft
| id action | role | B | dev | expected, source | happy | bad 1 | bad 2 | tags |
|---|---|---|---|---|---|---|---|---|
| D1 pick from list, search | O V private | S C | D P | click takes S§2 | picked; search by name/position | following: refused; no match; taken not listed | double click | csv, draft, draft-lead, phone, player-card, viewer |
| D2 unranked player: draft/sign/no team | O V | S C | D | S§4 | drafted | blank | already drafted; namesake | add-players, csv, draft |
| D3 swap pick | O V | S C | D | S§6 swap | same number | cancel | already-drafted player | csv, draft, player-card, viewer |
| D4 undo | O V | S C | D P | latest only S§6 | back | none left | follower cannot | csv, draft, draft-lead, phone, player-card, udfa, undo, viewer |
| D5 update our picks | O V | S C | D | H (USER_GUIDE) | strip | text/zero/duplicate | cancel | csv, draft |
| D6 export/load picks | all O | S C | D | S§7 reviewed | round trip | wrong file | unknown/duplicate players | csv, draft, files, udfa, undo |
| D7 export image | all | S C | D | H (USER_GUIDE) | picture is the whole board | failed export says so, no file; message names no missing button | scrolled: nothing cut off | csv, draft, files |
| D8a Run official | E A | S | D P | one writer S§6, PO | lead moves | held already or two at once | non-admin; old season | draft, draft-lead |
| D8b Stop running official | E A | S | D P | one writer S§6, PO | lead moves | held already or two at once | non-admin; old season | draft, draft-lead, saving |
| D8c Take the lead | E A | S | D P | one writer S§6, PO | lead moves | held already or two at once | non-admin; old season | draft, draft-lead, viewer |
| D8d Release their lead | E A | S | D P | one writer S§6, PO | lead moves | held already or two at once | non-admin; old season | draft, draft-lead, saving |
| D9a Run private | E V | S C | D | S§6 (X3) | starts from official, kept after reload | never reaches official or another person | signed out gone, back on sign-in | draft, draft-lead, udfa |
| D9b Continue official as private | E V | S C | D | S§6 (X3) | official replaces private | cancel keeps | not offered without a private draft | draft, draft-lead |
| D9c Follow official | E V | S C | D | S§6 (X3) | lead's picks arrive, private kept | still following after reload | offline: own draft back, nothing mixed | draft, draft-lead, saving |
| D10 edit board on draft | O V own | S C | D P | off by default S§6 | moved | not own board | old season | chart-rows, csv, draft, phone, player-card, ranking |
| D11 sidebars, full board, card | all | S C | D P | focus shows all S§2 | toggles | phone: change tab with a panel open | phone: open a card with a panel open | csv, draft, phone, player-card |
| D12 reset draft | O V | S C | D | says how many S§6, PR | says how many, cleared, signings stay | cancel / Escape keeps | offline: refused, nothing cleared later | csv, draft, saving, udfa, undo |

## UDFA
| id action | role | B | dev | expected, source | happy | bad 1 | bad 2 | tags |
|---|---|---|---|---|---|---|---|---|
| U1a Sign UDFA | O V | S C | D P | shut until draft done S§2 | signed | before draft done | already signed; blank | settings, udfa |
| U1b Sign, No Team | O V | S C | D P | shut until draft done S§2 | signed | before draft done | already signed; blank | settings, udfa |
| U1c Minicamp Invite | O V | S C | D P | shut until draft done S§2 | signed | before draft done | already signed; blank | settings, udfa |
| U2 undo | O V | S C | D | S§9 | back | none | follower | udfa, undo |
| U3 export/import signed | all O | S C | D | S§7 | round trip | wrong file | already drafted players | files, udfa, undo |
| U4 reset signings | O V | S C | D | PR | cleared, picks stay | cancel | offline | udfa, undo, viewer |

## Free Agency and Roster
| id action | role | B | dev | expected, source | happy | bad 1 | bad 2 | tags |
|---|---|---|---|---|---|---|---|---|
| F1 chart selector, visibility | E V | S C | D P | S§6 | shown | another's private | offline: not "empty" | chart-versions, phone, saving, viewer |
| F2a Sign FA | E V | S C | D P | S§2, S§4 | placed | blank; no matching row | already there | add-players, chart-rows, udfa |
| F2b Trade | E V | S C | D P | S§2, S§4 | placed | blank; no matching row | already there | add-players, chart-rows, udfa |
| F2c Add as FA Target | E V | S C | D P | S§2, S§4 | placed | blank; no matching row | already there | add-players, chart-rows, udfa |
| F2d Add as Trade Target | E V | S C | D P | S§2, S§4 | placed | blank; no matching row | already there | add-players, chart-rows, udfa |
| F3a to another spot | E V | S C | D P | S§2 | kept after reload | read-only or old season | late snapshot | chart-drag, chart-rows, phone, seasons |
| F3b to another row | E V | S C | D P | S§2 | kept after reload | read-only or old season | late snapshot | chart-drag, chart-rows, phone, seasons |
| F3c to practice squad | E V | S C | D P | S§2 | kept after reload | read-only or old season | late snapshot | chart-drag, chart-rows, seasons |
| F3d to reserve | E V | S C | D P | S§2 | kept after reload | read-only or old season | late snapshot | chart-drag, chart-rows, seasons |
| F3e to Injury Reserve | E V | S C | D P | S§2 | kept after reload | read-only or old season | late snapshot | chart-drag, chart-rows, seasons |
| F3f to Cut Panel | E V | S C | D P | S§2 | kept after reload | read-only or old season | late snapshot | chart-drag, chart-rows, phone, seasons |
| F3g back out of IR | E V | S C | D P | S§2 | kept after reload | read-only or old season | late snapshot | chart-drag, seasons |
| F3h back out of Cut Panel | E V | S C | D P | S§2 | kept after reload | read-only or old season | late snapshot | chart-drag, phone, seasons |
| F4a add a row | E V | S C | D | H (USER_GUIDE) | kept | cancel or duplicate | read-only; limits | chart-drag, chart-rows |
| F4b delete a row with players | E V | S C | D | H (USER_GUIDE) | kept | cancel or duplicate | read-only; limits | chart-drag, chart-rows, undo |
| F4c reorder rows | E V | S C | D | H (USER_GUIDE) | kept | cancel or duplicate | read-only; limits | chart-drag, chart-rows |
| F4d spots minus | E V | S C | D | H (USER_GUIDE) | kept | cancel or duplicate | read-only; limits | chart-drag, chart-rows |
| F4e spots plus | E V | S C | D | H (USER_GUIDE) | kept | cancel or duplicate | read-only; limits | chart-drag, chart-rows |
| F5 undo, zoom | E V | S C | D P | S§9 | works | nothing to undo | zoom limits | chart-drag, chart-rows, csv, undo, viewer |
| F6 import positions / sync from stages | E V | S C | D | only adds S§2 | fills gaps | nothing to take | run twice | chart-rows, chart-versions, udfa |
| F7 CSV import/export/template | E V | S C | D | no gaps S§7 | round trip | wrong file | unknown positions; twice | files, undo |
| F8 auto-fetch / paste depth chart | E V | S C | D | H (USER_GUIDE) | loaded | nonsense | fetch fails | csv, files, phone |
| F9a Take official | E V (publish: O) | S C | D | cuts not lost, explicit S§6, PO | done | cancel | non-holder; old season | chart-versions, seasons |
| F9b Fill gaps | E V (publish: O) | S C | D | cuts not lost, explicit S§6, PO | done | cancel | non-holder; old season | chart-versions |
| F9c Make official | E V (publish: O) | S C | D | cuts not lost, explicit S§6, PO | done | cancel | non-holder; old season | chart-versions |
| F10 maintain/release official | E A | S | D | S§6 | moves | two at once | non-admin release other's | chart-versions |
| F11 reset FA / Roster | E V | S C | D | official untouched PR | reset | cancel | offline; old season | chart-drag, chart-versions, csv, undo, viewer |

## Drag and drop on the depth charts: states covered
| file | states |
|---|---|
| shared/chartdrag.spec.js | each destination, occupied spot, outside, click, offline, second tab, old season, rows, undo, middle of a row out and back (F3i) |
| shared/chartmatrix.spec.js | every kind of start onto every kind of target, empty and taken; random drags and undos, seeds 1 to 3, with and without the known drop faults |
| shared/dropaim.spec.js | pointer on a gap, on the empty first spot, on the end of a row; card held by its middle and near its left edge |
| shared/signing.spec.js | F2a to F2d: placed once, blank, no matching row, twice, closed |

Red while these faults stand: a drop goes to where the card overlaps most, not to the pointer (dropaim, the
unrestricted matrix runs, F3g, F3h, F3i on the way back); Undo takes back another tab's change (F5); a player
signed a second time stands twice (signing). Not checked against a broken app yet. Not covered: touch, CSV build,
signed-out viewer, Draft board and Scouting drags.

The Roster closing gaps in practice squad and reserve is taken from tidy(); SPEC says nothing about it.

## The Reviewer's four states that could lose work or stop a show
| state | file | not yet |
|---|---|---|
| database emptied | shared/disaster.spec.js | a second expert with work of their own |

**Before going live:** every expert downloads their own backup, not only the admin. After a total loss an
expert's written remarks come back only through that expert's own restore (a remark is its writer's).
| full class, ten boards, ten experts | shared/fullsize.spec.js | ten experts at once on one draft; load picks |
| end of the draft | shared/draftend.spec.js | double click on a drafted card |
| undo, reset, load picks, private draft beside signings | shared/draftend.spec.js | a signing made in a private draft |

An expert's remarks come back only with that expert's own restore.
Random runs: shared/draftrun.spec.js (draft), shared/chartmatrix.spec.js (charts). None of these files has been
checked against a broken app yet.

## Missing rows the Reviewer added
| id action | role | B | dev | expected, source | happy | bad 1 | bad 2 | tags |
|---|---|---|---|---|---|---|---|---|
| R1 review: pick a match | all | S C | D P | S§4 | chosen | undecided blocks confirm | cancel writes nothing | add-players |
| R2 review: New player | all | S C | D | S§4 | new record | namesake | back to entry keeps it | add-players |
| R3 review: Card | all | S C | D P | S§4 | opens over review | close loses nothing | edit then cancel | add-players, player-card |
| R4 review: leave a line out | all | S C | D | S§4 | left out | all left out | back and forth | add-players, phone |
| R5 review: back to entry, confirm | all | S C | D | S§4 | data kept | confirm while undecided | double click | add-players |
| C1 open card: click, right-click, long press; board, Picks, Your picks, Signed | all | S C | D P | S§3 | opens | removed player | under a floating button | csv, phone, player-card, udfa |
| C2 edit from card: opinions on Draft/UDFA, facts on Roster/FA, remarks (also old season) | E V | S C | D | S§3, S§5 | saved | cancel | read-only | boards, csv, phone, player-card |
| T1 template downloads: Add Players, Roster, FA | all | S C | D | H | file imports back | edited wrong | twice | add-players, files |
| T2 position suggestions; Enter in Add Players rows | all | S C | D | S§4 | suggested, next row | unknown position | Enter on empty row | add-players, phone |
| A1 address ?board (other season), ?player, ?matrixUrl (unsafe), ?help | all | S C | D | S§9 | opens | unknown value | unsafe link refused | navigation, player-card |

## Batch 1 state
Draft D1-D12: tests/golive/shared/draft.spec.js, desktop, shared build. Gaps are listed in the report to the Reviewer.

## Order of batches
1 Draft. 2 Header and Manage. 3 Free Agency and Roster. 4 Scouting. 5 UDFA. 6 Settings and the rest.
Every bad path proves its bad state, reads stored data, checks after reload, and has been red once.
