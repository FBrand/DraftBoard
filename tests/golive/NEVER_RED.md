# Not yet seen to fail

The nine older files that were only partly red-checked (140 tests) were run against broken apps.
These have not failed under any breakage tried. That does not show they are wrong; it is not shown that they can catch anything.

- charttools | roster › F7 bad: a file cut off halfway is named for what it holds, and nothing changes unconfirmed
- charttools | roster › F7 bad: a file that is empty changes nothing and says so
- charttools | roster › F7 bad: a file that is a header only changes nothing and says so
- charttools | fa › F7 bad: a file cut off halfway is named for what it holds, and nothing changes unconfirmed
- charttools | fa › F7 bad: a file that is empty changes nothing and says so
- charttools | fa › F7 bad: a file that is a header only changes nothing and says so
- ownership | S22 happy: my board is emptied into one, nobody else's is touched, and it stays so
- restore | M12b a stranger's file › happy: it is read and listed before anything is written
- restore | M12b a stranger's file › bad: their private board is in the file, and is neither offered nor written
- restore | M13d back to live › bad: a reload stays on the file and still says so
- restore | M13d back to live › bad: nothing of the file reaches the database
- restore | M12a an expert restores their own work › bad: what was made after the file is not deleted
- scouting | S4 drag in the ranking › bad: dropped outside the list, nobody moves
- scouting | S5 round and tier › bad: zero is not stored as a round
- scouting | S5 round and tier › bad: a negative number is not stored as a round
- scouting | S7 remarks › bad: blank is not added
- scouting | S8 edit name › bad: Cancel keeps the old name
- scoutplayers | S2 search and filter › bad: dragging while searching keeps everybody the search hides where they were
- scoutplayers | S12 add a player › bad: Cancel after the review writes nothing
- scoutplayers | S10 fold a duplicate › bad: Cancel keeps both
- seasons | M9 roll over › bad: two experts at once make one season with one shared board
- seasons | M9 roll over › bad: offline nothing is made, then or later
- seasons | M7 look at another season › bad: the season already open cannot be opened again
- seasons | M7 look at another season › bad: with only one season there is nothing to roll back to
