# Go-live suite: inventory (for review)

Base firebase0.2-upstream 9979f26. Role: V visitor, E expert, O owner/maintainer/lead, A admin. B: S shared, C CSV.
Dev: D desktop, P phone. Source: S§n SPEC, PR/PB/PO/PF/PH = PLAN RESET/BOARD-COPY/OFFICIAL-BUTTON/FILTER/HELP,
R firestore.rules, H in-app help, "?" none found (to report, not to choose). Checks per action: screen, stored,
after reload, and a second person's screen for shared work. "none:" = no realistic second bad path (for the user).
Existing = specs that look related by name; not yet read line by line.

## Header and everywhere
| id action | role | B | dev | expected, source | existing | happy | bad 1 | bad 2 |
|---|---|---|---|---|---|---|---|---|
| G1 phase tab | all | S C | D P | stage opens, linkable S§9 | core, activeTabVisible | tab and address | unknown ?view= | Back/Forward, reload |
| G2 Help open/topic/close | all | S C | D P | PH, S§9 | help | screen's topic | unknown ?help= | Escape/outside; phone: under floating button |
| G3 Sign in | E | S | D P | invited only S§6 | showIsAdmins | name shown | not invited | popup closed; offline |
| G4 Sign out | E | S | D P | asks with unsent changes, F A40 | signOut | signed out | unsent: cancel keeps | second tab still open |
| G5 Check access again | E | S | D | unconfirmed cannot edit R, permissions | - | confirms | still offline | withdrawn meanwhile |
| G6a Try again | E V | S | D | failed save visible, work kept S§9 | writeRefused, storageFull | sends | still offline | reload first |
| G6b Save to a file | E V | S | D | failed save visible, work kept S§9 | writeRefused, storageFull | file holds the unsent | storage unavailable | double click |
| G6c Discard them | E V | S | D | failed save visible, work kept S§9 | writeRefused, storageFull | gone | cancel keeps | second tab |
| G7 Reload / season-moved banner, error screen | all | S C | D | text on screen is true | - | reloads current | with unsent changes | offline reload |
| G8 Toast dismiss | all | S | D | text on screen is true | - | closes | a second message while the first shows | the screen changes under it |

## Manage menu
| id action | role | B | dev | expected, source | existing | happy | bad 1 | bad 2 |
|---|---|---|---|---|---|---|---|---|
| M1 Your Name | E | S | D | PLAN-DISPLAY-NAME | displayName | second sees it | blank | over 40 chars; offline |
| M2 invite | A | S | D P | only admin S§6, R | adminWrites | can sign in | non-admin not offered/refused | bad address; twice |
| M3 revoke / reinstate | A | S | D | S§6 deactivation, releases holdings | claimRevoked, revokedLead | access ends/returns | own account | target editing right now |
| M4 make/remove admin | A | S | D | not themselves S§6 | - | rights follow | own account | target has window open |
| M5 New Consensus Board | E | S | D | first rollover makes it S§5 | - | one board | not offered if exists | two experts at once |
| M6 Data problems | all | C | D | H (USER_GUIDE) | files | list | hidden when none | broken file |
| M7 view another season | all | S C | D P | older read-only S§5 | archivedDraft, archivedRoster, seasons | looked at | edit refused | reload/deep link |
| M8 work in year / make it the show's | E A V? | S | D | S§5 | seasonTwoExperts, showIsAdmins | follows | non-admin | frozen board stays frozen |
| M9 roll over | E V | S C | D P | S§5, S§12.3 | rolloverYear, newSeason2027 | season, boards, carry-over | taken/blank year | two experts at once; double click |
| M10 leave/scrap season | E A V | S C | D | wipes own FA/roster, S§5; R | seasonTwoExperts | back a season | cancel | others still in it; show's season |
| M11 backup download | all | S C | D P | whole file S§7 | backup, backupExpert | complete file | data unreadable | offline |
| M12a import own work | all | S C | D P | reviewed first S§7, S§6 admin | restore, restoreExtras, filesExtras | restored | cut-off file | same file twice |
| M12b a stranger's file | all | S C | D P | reviewed first S§7, S§6 admin | restore, restoreExtras, filesExtras | asked first | cancel | newer version |
| M12c old-app file, questions and ticks | all | S C | D P | reviewed first S§7, S§6 admin | restore, restoreExtras, filesExtras | as ticked | nothing ticked | cancel |
| M12d admin restores published data, by kind | all | S C | D P | reviewed first S§7, S§6 admin | restore, restoreExtras, filesExtras | restored | non-admin | nothing overwritten |
| M13a Back up | all | S C | D P | PLAN-BACKUP-WINDOW, PLAN-BACKUP-2026-12-27 | backup | file | backup incomplete | offline |
| M13b Not now | all | S C | D P | PLAN-BACKUP-WINDOW, PLAN-BACKUP-2026-12-27 | backup | reminder goes | reload | second tab |
| M13c Allow permanent storage | all | S C | D P | PLAN-BACKUP-WINDOW, PLAN-BACKUP-2026-12-27 | backup | kept | browser refuses | reload |
| M13d Back to live | all | S C | D P | PLAN-BACKUP-WINDOW, PLAN-BACKUP-2026-12-27 | backup | live data | edit refused while file data | reload |
| M14 Reset Season | E V | S C | D P | own work only, official untouched PR | reset, resetLate | ticked reset | cancel; nothing ticked | offline; backup incomplete; old season not offered |

## Scouting
| id action | role | B | dev | expected, source | existing | happy | bad 1 | bad 2 |
|---|---|---|---|---|---|---|---|---|
| S1 switch board | all | S C | D P | linkable S§9; visibility S§6 | boardSwitch, privateBoardsLive | board shown | private board of another | unknown ?board= |
| S2 search, filter, group by, collapse | all | S C | D P | S§2, PF | scoutingBar | narrows | no match | reload/other board keeps sane |
| S3 select player, card prev/next | all | S C | D P | S§3 | candidateCard | card | ends of list | removed meanwhile |
| S4 drag rank/tier/round/unranked | O V own | S C | D P | ranks unique S§2 | boardPlacements, touchDrag | kept | read-only board | old season; offline; drop outside |
| S5 card numbers, total rank | O V own | S C | D | S§2, S§3 | pickRound | updates | text/negative/huge | double edit by two tabs |
| S6 tags | O V own | S C | D P | four tags S§3 | tagsFresh | toggle | read-only | reload right after |
| S7 remarks add/remove | E V | S C | D P | own voice, season S§3, S§5, S§12.7 | addedRemarks, remarksByAuthor, ownRemarks | shown under author | blank | cannot remove another's; offline |
| S8 edit name/position/school | E V | S C | D | base position S§8, S§11 | correctedName, namesakes | renamed everywhere | blank name | viewer's correction stays local and hides no later shared data |
| S9 facts | E V | S C | D | S§3; show picks are lead's R | playerRecords, pickField | kept | out of range | viewer's correction stays local and hides no later shared data |
| S10 merge duplicate | E V | S C | D | confirmed, never alone S§8 | namesakes | one player | with himself | viewer's correction stays local and hides no later shared data |
| S11 clear card / remove / restore | E V | S C | D | R no hard delete | removePlayer, readdRemoved, deleteProtection | gone and back | cancel | viewer's correction stays local and hides no later shared data |
| S12 add players, rows | O V own | S C | D P | verify step S§4 | addPlayers, addPlayersRows, addKnownPlayer | added | no name | collision blocks; cancel writes nothing |
| S13 add players, CSV/template | O V own | S C | D | S§4 | bigImport, importReview, reviewList, importSummary | reviewed, added | wrong/cut-off file | same file twice; namesakes |
| S14 undo | O V own | S C | D P | S§9 | - | step back | nothing to undo | after board switch; after another's change |
| S15 New Board | E V | S C | D P | PB | newBoard, boardCopy | made | blank/no file/bad file | double click; cancel; offline |
| S16 Copy this board | E V | S C | D | PB | boardCopy, viewerSeason | own copy | cancel | source private; old season not offered |
| S17 Delete this board | O | S C | D | own only, confirm PR | deleteBoard | gone | cancel | not offered on others'; offline |
| S18 Rename | O V own | S C | D | S§6 | renameBoard | renamed | blank | not offered on others'; cancel |
| S19 claim/release board | E | S | D | S§6, R | claimAgain, claimRevoked, whoMayEdit | moves | held by another | two claim at once |
| S20 shared board role | E A | S | D | S§6 one writer | maintainers, onlyLooking | moves | two at once | release another's: admin only |
| S21 export CSV | all | S C | D | S§7 | files | matches board | nobody ranked | name starting "="; remarks unreadable |
| S22 Reset Scouting | E V | S C | D | PR | reset | one empty board | cancel | no own board: not offered; offline |
| S23a Team | E V | S C | D P | S§2, S§8, S§12.5 | lineupMatrix, columnOrder, cutoffs, sameBars | applied and kept | nonsense/empty/duplicate | cancel; reload |
| S23b App team | E V | S C | D P | S§2, S§8, S§12.5 | lineupMatrix, columnOrder, cutoffs, sameBars | applied and kept | nonsense/empty/duplicate | cancel; reload |
| S23c Picks per round | E V | S C | D P | S§2, S§8, S§12.5 | lineupMatrix, columnOrder, cutoffs, sameBars | applied and kept | nonsense/empty/duplicate | cancel; reload |
| S23d Who can fill whose slot | E V | S C | D P | S§2, S§8, S§12.5 | lineupMatrix, columnOrder, cutoffs, sameBars | applied and kept | nonsense/empty/duplicate | cancel; reload |
| S23e Line-up: tick, add, remove a name | E V | S C | D P | S§2, S§8, S§12.5 | lineupMatrix, columnOrder, cutoffs, sameBars | applied and kept | nonsense/empty/duplicate | cancel; reload |
| S23f Positional value | E V | S C | D P | S§2, S§8, S§12.5 | lineupMatrix, columnOrder, cutoffs, sameBars | applied and kept | nonsense/empty/duplicate | cancel; reload |
| S23g Draft board columns | E V | S C | D P | S§2, S§8, S§12.5 | lineupMatrix, columnOrder, cutoffs, sameBars | applied and kept | nonsense/empty/duplicate | cancel; reload |
| S23h Matrix link | E V | S C | D P | S§2, S§8, S§12.5 | lineupMatrix, columnOrder, cutoffs, sameBars | applied and kept | nonsense/empty/duplicate | cancel; reload |
| S23i each reset to default | E V | S C | D P | S§2, S§8, S§12.5 | lineupMatrix, columnOrder, cutoffs, sameBars | applied and kept | nonsense/empty/duplicate | cancel; reload |

## Draft
| id action | role | B | dev | expected, source | existing | happy | bad 1 | bad 2 |
|---|---|---|---|---|---|---|---|---|
| D1 pick from list, search | O V private | S C | D P | click takes S§2 | pickAtOnce, doubleClickDraft, phoneDraftHold | picked | following: refused | double click; late snapshot |
| D2 unranked player: draft/sign/no team | O V | S C | D | S§4 | draftOffBoard, noNewRecords | drafted | blank | already drafted; namesake |
| D3 swap pick | O V | S C | D | S§6 swap | swapPick | same number | cancel | already-drafted player |
| D4 undo | O V | S C | D P | latest only S§6 | undoPicks, resetLate | back | none left | follower cannot |
| D5 update our picks | O V | S C | D | H (USER_GUIDE) | - | strip | text/zero/duplicate | cancel |
| D6 export/load picks | all O | S C | D | S§7 reviewed | loadPicks, csv files | round trip | wrong file | unknown/duplicate players |
| D7 export image | all | S C | D | H (USER_GUIDE) | - | image | empty board | scrolled and zoomed: image holds whole board |
| D8a Run official | E A | S | D P | one writer S§6, PO | leadRecords, leadTeam, twoLeadPages, revokedLead, officialClosed | lead moves | held already or two at once | non-admin; old season |
| D8b Stop running official | E A | S | D P | one writer S§6, PO | leadRecords, leadTeam, twoLeadPages, revokedLead, officialClosed | lead moves | held already or two at once | non-admin; old season |
| D8c Take the lead | E A | S | D P | one writer S§6, PO | leadRecords, leadTeam, twoLeadPages, revokedLead, officialClosed | lead moves | held already or two at once | non-admin; old season |
| D8d Release their lead | E A | S | D P | one writer S§6, PO | leadRecords, leadTeam, twoLeadPages, revokedLead, officialClosed | lead moves | held already or two at once | non-admin; old season |
| D9a Run private | E V | S C | D | S§6 (X3) | ownDraft, ownDraftEdges, officialChoice | switches, nothing lost | cancel | reload; sign out and in |
| D9b Continue official as private | E V | S C | D | S§6 (X3) | ownDraft, ownDraftEdges, officialChoice | switches, nothing lost | cancel | reload; sign out and in |
| D9c Follow official | E V | S C | D | S§6 (X3) | ownDraft, ownDraftEdges, officialChoice | switches, nothing lost | cancel | reload; sign out and in |
| D10 edit board on draft | O V own | S C | D P | off by default S§6 | boardPlacements | moved | not own board | old season |
| D11 sidebars, full board, card | all | S C | D P | focus shows all S§2 | layout, core, modalReach | toggles | phone: change tab with a panel open | phone: open a card with a panel open |
| D12 reset draft | O V | S C | D | says how many S§6, PR | reset | cleared, signings stay | cancel | offline |

## UDFA
| id action | role | B | dev | expected, source | existing | happy | bad 1 | bad 2 |
|---|---|---|---|---|---|---|---|---|
| U1a Sign UDFA | O V | S C | D P | shut until draft done S§2 | udfaImport, draftComplete | signed | before draft done | already signed; blank |
| U1b Sign, No Team | O V | S C | D P | shut until draft done S§2 | udfaImport, draftComplete | signed | before draft done | already signed; blank |
| U1c Minicamp Invite | O V | S C | D P | shut until draft done S§2 | udfaImport, draftComplete | signed | before draft done | already signed; blank |
| U2 undo | O V | S C | D | S§9 | undoPicks | back | none | follower |
| U3 export/import signed | all O | S C | D | S§7 | udfaImport | round trip | wrong file | already drafted players |
| U4 reset signings | O V | S C | D | PR | reset | cleared, picks stay | cancel | offline |

## Free Agency and Roster
| id action | role | B | dev | expected, source | existing | happy | bad 1 | bad 2 |
|---|---|---|---|---|---|---|---|---|
| F1 chart selector, visibility | E V | S C | D P | S§6 | chartSelector, liveCharts, visibilityStyle | shown | another's private | offline: not "empty" |
| F2a Sign FA | E V | S C | D P | S§2, S§4 | positionSuggest, noRowToCuts, addKnownPlayer | placed | blank; no matching row | already there |
| F2b Trade | E V | S C | D P | S§2, S§4 | positionSuggest, noRowToCuts, addKnownPlayer | placed | blank; no matching row | already there |
| F2c Add as FA Target | E V | S C | D P | S§2, S§4 | positionSuggest, noRowToCuts, addKnownPlayer | placed | blank; no matching row | already there |
| F2d Add as Trade Target | E V | S C | D P | S§2, S§4 | positionSuggest, noRowToCuts, addKnownPlayer | placed | blank; no matching row | already there |
| F3a to another spot | E V | S C | D P | S§2 | touchDrag, irActivation | kept after reload | read-only or old season | late snapshot |
| F3b to another row | E V | S C | D P | S§2 | touchDrag, irActivation | kept after reload | read-only or old season | late snapshot |
| F3c to practice squad | E V | S C | D P | S§2 | touchDrag, irActivation | kept after reload | read-only or old season | late snapshot |
| F3d to reserve | E V | S C | D P | S§2 | touchDrag, irActivation | kept after reload | read-only or old season | late snapshot |
| F3e to Injury Reserve | E V | S C | D P | S§2 | touchDrag, irActivation | kept after reload | read-only or old season | late snapshot |
| F3f to Cut Panel | E V | S C | D P | S§2 | touchDrag, irActivation | kept after reload | read-only or old season | late snapshot |
| F3g back out of IR | E V | S C | D P | S§2 | touchDrag, irActivation | kept after reload | read-only or old season | late snapshot |
| F3h back out of Cut Panel | E V | S C | D P | S§2 | touchDrag, irActivation | kept after reload | read-only or old season | late snapshot |
| F4a add a row | E V | S C | D | H (USER_GUIDE) | officialRoster | kept | cancel or duplicate | read-only; limits |
| F4b delete a row with players | E V | S C | D | H (USER_GUIDE) | officialRoster | kept | cancel or duplicate | read-only; limits |
| F4c reorder rows | E V | S C | D | H (USER_GUIDE) | officialRoster | kept | cancel or duplicate | read-only; limits |
| F4d spots minus | E V | S C | D | H (USER_GUIDE) | officialRoster | kept | cancel or duplicate | read-only; limits |
| F4e spots plus | E V | S C | D | H (USER_GUIDE) | officialRoster | kept | cancel or duplicate | read-only; limits |
| F5 undo, zoom | E V | S C | D P | S§9 | boardZoom | works | nothing to undo | zoom limits |
| F6 import positions / sync from stages | E V | S C | D | only adds S§2 | - | fills gaps | nothing to take | run twice |
| F7 CSV import/export/template | E V | S C | D | no gaps S§7 | importReview | round trip | wrong file | unknown positions; twice |
| F8 auto-fetch / paste depth chart | E V | S C | D | H (USER_GUIDE) | pasteChart | loaded | nonsense | fetch fails |
| F9a Take official | E V (publish: O) | S C | D | cuts not lost, explicit S§6, PO | officialChoice, officialUntouched, sameBars | done | cancel | non-holder; old season |
| F9b Fill gaps | E V (publish: O) | S C | D | cuts not lost, explicit S§6, PO | officialChoice, officialUntouched, sameBars | done | cancel | non-holder; old season |
| F9c Make official | E V (publish: O) | S C | D | cuts not lost, explicit S§6, PO | officialChoice, officialUntouched, sameBars | done | cancel | non-holder; old season |
| F10 maintain/release official | E A | S | D | S§6 | maintainers | moves | two at once | non-admin release other's |
| F11 reset FA / Roster | E V | S C | D | official untouched PR | reset | reset | cancel | offline; old season |

## Missing rows the Reviewer added
| id action | role | B | dev | expected, source | existing | happy | bad 1 | bad 2 |
|---|---|---|---|---|---|---|---|---|
| R1 review: pick a match | all | S C | D P | S§4 | - | chosen | undecided blocks confirm | cancel writes nothing |
| R2 review: New player | all | S C | D | S§4 | - | new record | namesake | back to entry keeps it |
| R3 review: Card | all | S C | D P | S§4 | - | opens over review | close loses nothing | edit then cancel |
| R4 review: leave a line out | all | S C | D | S§4 | - | left out | all left out | back and forth |
| R5 review: back to entry, confirm | all | S C | D | S§4 | - | data kept | confirm while undecided | double click |
| C1 open card: click, right-click, long press; board, Picks, Your picks, Signed | all | S C | D P | S§3 | - | opens | removed player | under a floating button |
| C2 edit from card: opinions on Draft/UDFA, facts on Roster/FA, remarks (also old season) | E V | S C | D | S§3, S§5 | - | saved | cancel | read-only |
| T1 template downloads: Add Players, Roster, FA | all | S C | D | H | - | file imports back | edited wrong | twice |
| T2 position suggestions; Enter in Add Players rows | all | S C | D | S§4 | - | suggested, next row | unknown position | Enter on empty row |
| A1 address ?board (other season), ?player, ?matrixUrl (unsafe), ?help | all | S C | D | S§9 | - | opens | unknown value | unsafe link refused |

## Batch 1 state
Draft D1-D12: tests/golive/shared/draft.spec.js, desktop, shared build. Gaps are listed in the report to the Reviewer.

## Order of batches
1 Draft. 2 Header and Manage. 3 Free Agency and Roster. 4 Scouting. 5 UDFA. 6 Settings and the rest.
Every bad path proves its bad state, reads stored data, checks after reload, and has been red once.
