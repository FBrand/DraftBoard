# Go-live suite: every UI action

Roles: V visitor (not signed in), E expert, O owner or maintainer or lead, A admin.
Expected behaviour: docs/SPEC.md and the in-app help; where they are silent, the code, marked "as built".
Bad paths list only what can really go wrong. Status: [ ] not written, [x] written and passing, [!] failing.
Written so far (tests/golive/shared/boards.spec.js): S15 [!], S16 [x], S17 [x], S18 [x], S21 [x].

## Everywhere
| id | action | who | happy | bad |
|---|---|---|---|---|
| G1 | Switch phase tab | all | tab opens, address follows | unknown ?view=; Back and Forward |
| G2 | Open Help, choose a topic, close | all | the screen's topic opens | unknown ?help=; Escape and click outside close |
| G3 | Sign in / Sign out / Check access again | V E | name shown, then gone | not invited; invitation withdrawn; sign out with unsent changes asks |
| G4 | Sync status: retry, save to file, discard unsent | E | retry sends | offline; refused write; discard asks first |
| G5 | Reload banner / season moved banner / error screen | all | reloads to current | unsent changes survive |

## Manage menu
| M1 | Your Name | E | others see it | empty; too long |
| M2 | Manage Experts: invite | A | invited, can sign in | not admin; invalid address; already invited |
| M3 | Manage Experts: revoke / reinstate | A | access ends / returns | own account; while that expert is editing |
| M4 | Manage Experts: make / remove admin | A | rights follow | own account; not admin |
| M5 | New Consensus Board | E | one shared board | one exists already; two experts at once |
| M6 | Data problems | all | list opens | hidden when there are none |
| M7 | Seasons: view another season | all | older one read-only | edit attempts refused |
| M8 | Seasons: work in year / make it the show's | E A | follows | not admin; scrapped year |
| M9 | Seasons: roll over | E | new season made | year taken; not a year; two experts at once |
| M10 | Seasons: leave (scrap) a season | E A | left | cancel; the show's season; others still in it |
| M11 | Backup: download | all | whole file | storage unavailable; incomplete data |
| M12 | Backup: import, tick, restore | all | restored | not JSON; foreign file; newer version; cancel |
| M13 | Back up reminder / Allow permanent storage / Back to live | all | as labelled | "Not now"; refused by browser |
| M14 | Reset Season (backup first, stages) | E V | ticked stages reset, official untouched | cancel; nothing ticked; offline; backup incomplete |

## Scouting
| S1 | Switch board (buttons, list, arrows) | all | board shown, address follows | private board of another; unknown ?board= |
| S2 | Search, tag filter, group by, collapse groups | all | list narrows | no match; unranked only |
| S3 | Select a player, card previous/next | all | card shows him | at the ends; removed meanwhile |
| S4 | Drag to rank, tier, round, unranked | O V(own) | stays after reload | read-only board; drop outside; older season |
| S5 | Round, tier, total rank, matrix numbers on card | O V(own) | entry updates | text, negative, huge, empty |
| S6 | Tags | O V(own) | toggle on, off | read-only board; not offered |
| S7 | Remarks add / remove | E V | under own voice | empty; another's remark |
| S8 | Identity edit (name, position, school) | E | renamed everywhere | empty name; a name already there |
| S9 | Facts (draft year, round, pick, team, UDFA) | E | kept | out of range; a pick that is the lead's |
| S10 | Merge a duplicate | E | one player | with himself; cancel |
| S11 | Clear card / Remove player / Restore removed | E | gone, back | keep (cancel); older season |
| S12 | Add players: rows | O V(own) | added | no name; already on board; unmatched unresolved |
| S13 | Add players: CSV and template | O V(own) | reviewed, added | not CSV; no name column; broken quotes |
| S14 | Undo | O V(own) | last move back | nothing to undo; after switching board |
| S15 | New Board (empty, CSV, copy; author; visibility) | E V | made | no name; file without players; offline |
| S16 | Copy this board | E V | own copy | copy of a private board; older season |
| S17 | Delete this board | O | gone after confirm | cancel; not own; offline |
| S18 | Rename Board | O V(own) | renamed | empty; too long |
| S19 | Claim / Release board | E | ownership moves | held by another; two claim at once |
| S20 | Maintain / Release shared board / Release their role | E A | role moves | two claim at once; not admin |
| S21 | Export Board CSV | all | file matches board | empty board; name starting "=" |
| S22 | Reset Scouting | E V | one empty board | cancel; no own board |
| S23 | Settings: team, app team, rounds, compatible, lineup, positions, columns, Matrix link | E V | applied | empty, duplicate, nonsense; "javascript:" link; not admin for show team; cancel |

## Draft
| D1 | Pick from list / search | O V(private) | pick at current number | following; double click; already drafted |
| D2 | Draft Unranked Player (draft, sign, no team) | O V | drafted | no name; already drafted |
| D3 | Swap a pick | O V | replaced | following; cancel |
| D4 | Undo | O V | last pick back | nothing to undo |
| D5 | Update Picks (our picks) | O V | strip updates | text, duplicates, zero; cancel |
| D6 | Export Picks / Load Picks | all O | round trip | not CSV; unknown players; duplicates |
| D7 | Export Board Image | all | image downloads | empty board |
| D8 | Run official / Stop / Take the lead / Release their lead | E A | lead moves | held already; two at once; not admin |
| D9 | Run private / Continue as private / Follow official | E V | switches, kept | nothing kept; restart cancel |
| D10 | Edit Board, drag on the draft board | O V(own) | moved | off by default; not own board |
| D11 | Sidebars, Full Board, player card from board | all | toggles | (view only: happy path) |
| D12 | Reset Draft | O V | picks cleared, signings stay | cancel; offline |

## UDFA
| U1 | Sign (Draft Unranked, list) | O V | signed | before the draft is over; already signed |
| U2 | Undo | O V | back | nothing to undo |
| U3 | Export / Import signed | all O | round trip | bad file; already drafted players |
| U4 | Reset UDFA Signings | O V | cleared, picks stay | cancel |

## Free Agency and Roster (depth charts)
| F1 | Chart selector: yours, official, another's; visibility | E V | shown | private chart of another; offline |
| F2 | Add Candidate / Sign Player | E V | placed | no name; already there; read-only chart |
| F3 | Drag between slots and positions | E V | stays | onto occupied; locked position; read-only; older season |
| F4 | Add / delete position, slots53 +/- | E V | changes | duplicate; delete with players; limits 0 and 6 |
| F5 | Undo, zoom | E V | works | nothing to undo; zoom limits |
| F6 | Import Positions from Roster / Sync from FA, Draft, UDFA | E V | fills empty slots only | nothing to take |
| F7 | Import CSV, export CSV, template | E V | round trip | wrong file; broken quotes; unknown positions |
| F8 | Auto-fetch / paste depth chart source | E V | loaded | nonsense; fetch fails |
| F9 | Official bar: adopt, fill, Make official | E O | published or taken | not maintainer; older season; cancel |
| F10 | Maintain / release official chart | E A | role moves | two at once |
| F11 | Reset Free Agency / Reset Roster | E V | back to official / empty | cancel; official untouched |

## Across the list
- Builds: shared (emulator) and CSV; desktop and phone.
- Two people at once: every write another open page should see.
- After each change: reload, and check what is stored, not only what is drawn.
