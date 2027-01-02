# Red tests by finding

From the full run of 1 Jan on app e5572fd: 836 tests, 755 passed, 81 red; one of the 81 was a test fault, fixed since. Without a finding: none.
Numbers are kept from earlier lists. No red test any more: 2, 3, 10, 16, 17, 20, 22.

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

## 14. Folding two picked players loses a pick / offered without reason (6)
- shared/merge › S10 bad: another expert folding two picks into one is refused and told why
- shared/merge › S10 bad: another expert is refused where one has a pick and the other signed undrafted that year
- shared/merge › S10 bad: another expert, where only the folded one has a pick, is refused and told why
- shared/merge › S10 bad: the lead folding two picks into one is refused and told why
- shared/merge › S10 bad: the lead is refused where one has a pick and the other signed undrafted that year
- shared/scoutplayers › S10 fold a duplicate › bad: two drafted records are not offered for folding, and both stay

## 15. Image export error names a button that is not there (1) [known, declined by the user]
- shared/draft › D7 export the board as an image › bad: the failure message sends nobody to a button that is not there

## 18. Other open page keeps the old expert name (1) [known, declined by the user]
- shared/experts › M1 Your Name › happy: another person's open page shows the new name without a reload

## 19. New Board takes a CSV without a name column (1) [known, declined by the user]
- shared/boards › S15 New Board › bad: a file without a name column is refused and no board is made

## 21. "Saving…" forever, no "unsaved" without a connection (1)
- shared/restore › M12 what a restore must not do › bad: the connection goes in the middle, what is not written is named, the same file finishes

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

## 31. Scouting shows the ranking before the board is read: all ??? for a moment, and a drag in that time is dropped (1)
- shared/scouting › S2 bad: after a reload the first ranking shown carries ranks, on a slow line

