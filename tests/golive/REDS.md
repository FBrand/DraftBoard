# Red tests by finding

From the full run of 31 Dec: 835 tests, 703 passed, 132 red. One red is not listed, as it passed 4 of 4 times alone (flaky): shared/scouting S14 happy, a drag is taken back. Without a finding: none.

## 1. Card boxes save old or empty values on leaving them (22) [known, declined by the user]
- shared/cardboxes › S5 bad: a matrix score somebody else types while the card is open survives a Tab through it
- shared/cardboxes › S5 bad: after a reload, Tab through the boxes changes nothing
- shared/cardboxes › S5 bad: after a reload, click through the boxes changes nothing
- shared/cardboxes › S5 bad: on the Draft screen too, a Tab through the card keeps what was set elsewhere
- shared/cardboxes › S5 bad: on the UDFA screen too, a Tab through the card keeps what was set elsewhere
- shared/cardboxes › S5 bad: round and tier set at another screen, then Tab through the boxes keeps them
- shared/cardboxes › S5 bad: round and tier set at another screen, then click through the boxes keeps them
- shared/cardboxes › S5 bad: the open player is dragged down the ranking, then Tab through the boxes leaves him there
- shared/cardboxes › S5 bad: the open player is dragged down the ranking, then click through the boxes leaves him there
- shared/cardboxes › S9 bad: Draft Year typed by somebody else, then Tab out of that box in the open card, is not stored over
- shared/cardboxes › S9 bad: Draft Year typed by somebody else, then click out of that box in the open card, is not stored over
- shared/cardboxes › S9 bad: Pick typed by somebody else, then Tab out of that box in the open card, is not stored over
- shared/cardboxes › S9 bad: Pick typed by somebody else, then click out of that box in the open card, is not stored over
- shared/cardboxes › S9 bad: Previous Team typed by somebody else, then Tab out of that box in the open card, is not stored over
- shared/cardboxes › S9 bad: Previous Team typed by somebody else, then click out of that box in the open card, is not stored over
- shared/cardboxes › S9 bad: Round typed by somebody else, then Tab out of that box in the open card, is not stored over
- shared/cardboxes › S9 bad: Round typed by somebody else, then click out of that box in the open card, is not stored over
- shared/cardboxes › S9 bad: Team typed by somebody else, then Tab out of that box in the open card, is not stored over
- shared/cardboxes › S9 bad: Team typed by somebody else, then click out of that box in the open card, is not stored over
- shared/cardboxes › S9 bad: on Free Agency, Team typed by somebody else, then Tab out of that box in the open card, is not stored over
- shared/cardboxes › S9 bad: on Free Agency, Team typed by somebody else, then click out of that box in the open card, is not stored over
- shared/scouting › S5 round and tier › bad: after a reload the open card shows the stored round, and leaving its boxes changes nothing

## 2. Drop lands on the overlapping spot, or the row label, not under the pointer (on a phone no finger position reaches an empty spot with a filled one after it) (34)
- phone/charts › Free Agency by finger › F3b happy: a finger moves the second player into the empty spot before them
- phone/charts › Free Agency by finger › F3h happy: and back out of it into the empty first spot, nobody lost
- phone/charts › Roster by finger › F3b happy: a finger moves the second player into the empty spot before them
- phone/charts › Roster by finger › F3h happy: and back out of it into the empty first spot, nobody lost
- shared/chartdrag › Free Agency: drag and drop › F3h happy: back out of the Cut Panel, kept after a reload, nobody lost
- shared/chartdrag › Free Agency: drag and drop › F3i happy: from the middle of a row to another row and back into the gap
- shared/chartdrag › Free Agency: drag and drop › F3i happy: from the middle of a row to the Cut Panel and back into the gap
- shared/chartdrag › Free Agency: drag and drop › F3i happy: from the middle of a row to the reserve and back into the gap
- shared/chartdrag › Roster: drag and drop › F3g happy: back out of Injury Reserve, kept after a reload, nobody lost
- shared/chartdrag › Roster: drag and drop › F3h happy: back out of the Cut Panel, kept after a reload, nobody lost
- shared/chartdrag › Roster: drag and drop › F3i happy: from the middle of a row to Injury Reserve and back into the gap
- shared/chartdrag › Roster: drag and drop › F3i happy: from the middle of a row to another row and back into the gap
- shared/chartdrag › Roster: drag and drop › F3i happy: from the middle of a row to the Cut Panel and back into the gap
- shared/chartdrag › Roster: drag and drop › F3i happy: from the middle of a row to the practice squad and back into the gap
- shared/chartdrag › Roster: drag and drop › F3i happy: from the middle of a row to the reserve and back into the gap
- shared/chartmatrix › Free Agency: the drag matrix › a random run of drags and undos (seed 1) › seed 1 step 1: Cole Christiansen D-LB.W-0:5 to cuts
- shared/chartmatrix › Free Agency: the drag matrix › a random run of drags and undos (seed 2) › seed 2 step 1: Chamarri Conner D-S.S-0:0 to O-RG-0:2
- shared/chartmatrix › Free Agency: the drag matrix › a random run of drags and undos (seed 3) › seed 3 step 1: Melvin Smith Jr. D-CB.L-0:1 to cuts
- shared/chartmatrix › Free Agency: the drag matrix › every kind of start onto every kind of target, empty and taken › 53 first -> empty 53 last: Chris Jones D-DT.1T-0:0 to O-WR.Z-0:2
- shared/chartmatrix › Roster: the drag matrix › a random run of drags and undos (seed 1) › seed 1 step 1: Amari McNeill D-DT.1T-0:6 to cuts
- shared/chartmatrix › Roster: the drag matrix › a random run of drags and undos (seed 2) › seed 2 step 1: Cam Jones D-LB.W-0:7 to O-RG-0:1
- shared/chartmatrix › Roster: the drag matrix › a random run of drags and undos (seed 3) › seed 3 step 1: Wesley Bissainthe D-LB.W-0:6 to ir
- shared/chartmatrix › Roster: the drag matrix › every kind of start onto every kind of target, empty and taken › 53 first -> empty 53 last: Chris Jones D-DT.1T-0:0 to O-WR.Z-0:2
- shared/dropaim › Free Agency: the spot under the pointer › bad: back into the gap between two players, held by its middle
- shared/dropaim › Free Agency: the spot under the pointer › bad: back into the gap between two players, held near its left edge
- shared/dropaim › Free Agency: the spot under the pointer › bad: into the empty first spot of a row, held by its middle
- shared/dropaim › Free Agency: the spot under the pointer › bad: into the empty first spot of a row, held near its left edge
- shared/dropaim › Free Agency: the spot under the pointer › bad: onto the empty spot at the end of a row, held by its middle
- shared/dropaim › Roster: the spot under the pointer › bad: back into the gap between two players, held by its middle
- shared/dropaim › Roster: the spot under the pointer › bad: back into the gap between two players, held near its left edge
- shared/dropaim › Roster: the spot under the pointer › bad: into the empty first spot of a row, held by its middle
- shared/dropaim › Roster: the spot under the pointer › bad: into the empty first spot of a row, held near its left edge
- shared/dropaim › Roster: the spot under the pointer › bad: onto the empty spot at the end of a row, held by its middle
- shared/dropaim › Roster: the spot under the pointer › bad: onto the empty spot at the end of a row, held near its left edge

## 3. Reserve spots cannot be reached or hit at common widths (3)
- shared/chartwidth › F3 bad: at 1280x720 every reserve spot of the Roster can be reached and takes the drop aimed at it
- shared/chartwidth › F3 bad: at 1440x900 every reserve spot of the Roster can be reached and takes the drop aimed at it
- shared/chartwidth › F3 bad: at 1920x1080 every reserve spot of the Roster can be reached and takes the drop aimed at it

## 4. Undo takes back another tab's change (charts, Scouting) (3) [known, declined by the user]
- shared/chartdrag › Free Agency: drag and drop › F5 bad: Undo does not take back what another tab did since
- shared/chartdrag › Roster: drag and drop › F5 bad: Undo does not take back what another tab did since
- shared/scouting › S14 undo › bad: it does not take back what another tab did since

## 5. Draft Undo after Update Our Picks or swap wipes another tab's picks (2) [known, declined by the user]
- shared/draftend › D4 bad: Undo after Update Our Picks here does not take back the picks made since in another tab
- shared/draftend › D4 bad: Undo after a swap here does not take back the picks made since in another tab

## 6. Settings Save overwrites another expert's change (6) [known, declined by the user]
- shared/settings › bad: Athletic Matrix link changed by another expert while my window is open survives my Save of something else
- shared/settings › bad: Draft board columns changed by another expert while my window is open survives my Save of something else
- shared/settings › bad: Picks per round changed by another expert while my window is open survives my Save of something else
- shared/settings › bad: Positional value changed by another expert while my window is open survives my Save of something else
- shared/settings › bad: Who can fill whose slot changed by another expert while my window is open survives my Save of something else
- shared/settings › bad: a line-up tick set by another expert while my window is open survives my Save of something else

## 7. A wrong file replaces the Roster / Free Agency chart, Undo off (6) [known, declined by the user]
- shared/charttools › fa › F7 bad: a file that is a picks file changes nothing and says so
- shared/charttools › fa › F7 bad: a file that is not a chart changes nothing and says so
- shared/charttools › fa › F7 bad: after a junk file is confirmed, Undo brings the chart back
- shared/charttools › roster › F7 bad: a file that is a picks file changes nothing and says so
- shared/charttools › roster › F7 bad: a file that is not a chart changes nothing and says so
- shared/charttools › roster › F7 bad: after a junk file is confirmed, Undo brings the chart back

## 8. UDFA import signs players from a wrong file (2) [known, declined by the user]
- shared/udfa › U3 bad: a file that is not a list signs nobody
- shared/udfa › U3 bad: a file that is without a name column signs nobody

## 9. Picks: wrong file read as players (2) [known, declined by the user]
- csv/draft › D6 export and load picks › bad: a file that is not a picks file writes nothing by itself
- shared/draft › D6 export and load picks › bad: a file that is not a picks file writes nothing by itself

## 10. Two players on one pick number accepted (2)
- csv/draft › D6 export and load picks › bad: two players on one pick number block the import
- shared/draft › D6 export and load picks › bad: two players on one pick number block the import

## 11. Update Our Picks drops or keeps bad numbers silently (2) [known, declined by the user]
- csv/draft › D5 update our picks › bad: only pick numbers that can exist are kept, each once
- shared/draft › D5 update our picks › bad: only pick numbers that can exist are kept, each once

## 12. Load Picks removes later signings (open, not being fixed) (1)
- shared/draftend › D6 bad: a picks file loaded over a draft with signings leaves every signing

## 13. Player can be signed twice (planned) (4) [known, declined by the user; asked again, 31 Dec]
- shared/signing › F2a Sign FA › bad: signed a second time, they stand on the chart once
- shared/signing › F2b Trade › bad: signed a second time, they stand on the chart once
- shared/signing › F2c Add as FA Target › bad: signed a second time, they stand on the chart once
- shared/signing › F2d Add as Trade Target › bad: signed a second time, they stand on the chart once

## 14. Folding two picked players loses a pick / offered without reason (7)
- shared/merge › S10 bad: another expert folding two picks into one is refused and told why
- shared/merge › S10 bad: another expert is refused where one has a pick and the other signed undrafted that year
- shared/merge › S10 bad: another expert, where only the folded one has a pick, is refused and told why
- shared/merge › S10 bad: the lead folding two picks into one is refused and told why
- shared/merge › S10 bad: the lead is refused where one has a pick and the other signed undrafted that year
- shared/scoutplayers › S10 fold a duplicate › bad: two drafted records are not offered for folding, and both stay
- shared/scoutplayers › S10 fold a duplicate › bad: two drafted records are not offered for folding, and both stay

## 15. Image export error names a button that is not there (1) [known, declined by the user]
- shared/draft › D7 export the board as an image › bad: the failure message sends nobody to a button that is not there

## 16. Offline pick not sent until Retry (1)
- shared/draft › Draft, connection and two pages › the waiting pick is sent once the database can be reached again, without a click

## 17. Choosing a season goes wrong when saving is slow / used account (6)
- shared/draft › Draft, an old season › "Back to" the season worked in goes there, though the write is slow
- shared/draft › Draft, an old season › choosing a season one has moved on from opens it, though the write is slow
- shared/seasonsused › M10 happy: a used account rolls back and is in the old season, though the write is slow
- shared/seasonsused › M8 happy: a used account chooses "Work in 2031" and is there, though the write is slow
- shared/seasonsused › M9 happy: a used account rolls over and is in the new season, at usual speed
- shared/seasonsused › M9 happy: a used account rolls over and is in the new season, though the write is slow

## 18. Other open page keeps the old expert name (1) [known, declined by the user]
- shared/experts › M1 Your Name › happy: another person's open page shows the new name without a reload

## 19. New Board takes a CSV without a name column (1) [known, declined by the user]
- shared/boards › S15 New Board › bad: a file without a name column is refused and no board is made

## 20. Save to a file / unsent list misses refused or waiting changes (4)
- shared/header › G6b save to a file › happy: the file holds the change that was not sent
- shared/header › G6b save to a file › happy: while the change is only waiting, the file holds it
- shared/header › G6b the list of what was not sent › bad: after 55 seconds of waiting it is called unsaved, and "Try again" is not offered
- shared/header › G6b the list of what was not sent › happy: the file carries the waiting change in "unsent"

## 21. "Saving…" forever, no "unsaved" without a connection (2)
Planned wording (plan E, not built): "DB connection lost [2 unsaved changes]". The tests that look for "unsaved" (header G6, G6b, the draft one) change when it is built.
- shared/header › G6 the connection gone › bad: within a minute the change is called unsaved and a file is offered
- shared/restore › M12 what a restore must not do › bad: the connection goes in the middle, what is not written is named, the same file finishes

## 22. Sign out while saving does not ask (sometimes) (1)
- shared/header › G4 sign out › bad: with a change still waiting for the connection, it asks too

## 23. Roll over accepts an earlier year (1) [known, declined by the user]
- shared/seasons › M9 roll over › bad: an earlier year that was never there is not started

## 24. Two experts make two consensus boards (1) [known, declined by the user]
- shared/manage › M5 New Consensus Board › bad: two experts at once make one board

## 25. A viewer who saved one setting no longer sees experts' later ones (1)
- shared/viewer › viewer, Settings › S23a bad: an expert changing another setting later still reaches the viewer

## 26. Another's chart reads "Nothing here yet" without a connection (2)
- shared/chartselector › F1 fa › F1 bad: without a connection another's chart is not shown as empty
- shared/chartselector › F1 roster › F1 bad: without a connection another's chart is not shown as empty

## 27. A viewer's own change hides later changes to the same record (8)
- csv/viewerhides › S8 bad: a corrected player takes the new name a newer file gives him
- csv/viewerhides › S8 bad: a corrected player takes the new team a newer file gives him
- csv/viewerhides › S9 bad: a player given a matrix score takes the new name a newer file gives him
- shared/viewerhides › D1 bad: a player the viewer corrected is still picked for them when the lead takes him
- shared/viewerhides › D3 bad: a team traded after the viewer's correction shows for them
- shared/viewerhides › D4 bad: a pick undone after the viewer's correction is undone for them too
- shared/viewerhides › S8 bad: a player the viewer corrected takes the new name an expert gives him
- shared/viewerhides › S9 bad: a player the viewer gave a matrix score takes the new name an expert gives him

## 28. Add Players takes a wrong file (web page, {"a":1}) as a player, "All clear" (2) [known, declined by the user]
- shared/entry › S13 CSV into Add Players › S13 bad: a file that is not a list adds nobody and says so
- shared/entry › S13 CSV into Add Players › S13 bad: a web page adds nobody and says so

## 29. Non-admin restore window claims the database holds everything (2) [known, declined by the user]
- shared/restore › M12d admin restores published data › bad: it does not claim the database holds everything while an entry is gone
- shared/restore › M12d admin restores published data › bad: somebody who is no admin is not offered it

## 30. A scouting board stores a round of 0 or -2 (2)
- shared/scouting › S5 round and tier › bad: a negative number is not stored as a round
- shared/scouting › S5 round and tier › bad: zero is not stored as a round

