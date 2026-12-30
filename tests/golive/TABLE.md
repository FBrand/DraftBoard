# Tests per inventory row

Full run of 30 Dec, each file against a fresh database; the viewer files were added and run after it. Read the columns like this:

- `happy` / `bad`: tests whose title names the row. A test naming two rows counts in both; `load`, `D (connection, pages)` and `F3` hold tests with no happy/bad in the title.
- `red now`: fail on today's app (faults, and the expectations of the signed plans).
- `red-checked`: per **file**, not per test. `yes` = the features of that file were broken on purpose and its tests noticed; `partly`, `no` as said.
- `where`: build and device. CSV and phone runs exist only where named.
- Not done: the second "states" case (a used account) beyond `seasonsused.spec.js`; touch drag.

| row | happy | bad | other | red now | where | red-checked |
|---|---|---|---|---|---|---|
| D1 | 8 | 12 | 3 | 0 | CSV desktop, phone (shared), shared desktop | draft: yes, draftend: partly, draftrun: partly |
| D2 | 2 | 4 | 0 | 0 | CSV desktop, shared desktop | draft: yes |
| D3 | 2 | 5 | 3 | 0 | CSV desktop, shared desktop | draft: yes, draftend: partly, draftrun: partly |
| D4 | 4 | 10 | 3 | 2 | CSV desktop, phone (shared), shared desktop | draft: yes, draftend: partly, draftrun: partly |
| D5 | 2 | 4 | 0 | 2 | CSV desktop, shared desktop | draft: yes |
| D6 | 2 | 10 | 0 | 5 | CSV desktop, shared desktop | draft: yes, draftend: partly |
| D7 | 2 | 5 | 0 | 1 | CSV desktop, shared desktop | draft: yes |
| D8 | 1 | 2 | 0 | 0 | phone (shared) | draft: yes |
| D8a | 1 | 2 | 0 | 0 | shared desktop | draft: yes |
| D8b | 1 | 2 | 0 | 0 | shared desktop | draft: yes |
| D8c | 1 | 2 | 0 | 0 | shared desktop | draft: yes |
| D8d | 1 | 2 | 0 | 0 | shared desktop | draft: yes |
| D9 | 2 | 5 | 0 | 0 | CSV desktop, shared desktop | draft: yes, draftend: partly |
| D9a | 1 | 2 | 0 | 0 | shared desktop | draft: yes |
| D9b | 1 | 2 | 0 | 0 | shared desktop | draft: yes |
| D9c | 1 | 2 | 0 | 0 | shared desktop | draft: yes |
| D10 | 3 | 7 | 0 | 0 | CSV desktop, phone (shared), shared desktop | draft: yes, dragaim: no |
| D11 | 3 | 6 | 0 | 0 | CSV desktop, phone (shared), shared desktop | draft: yes |
| D12 | 2 | 5 | 0 | 0 | CSV desktop, shared desktop | draft: yes, draftend: partly |
| F2 | 4 | 0 | 0 | 0 | CSV desktop, shared desktop | viewer: yes |
| F2a | 1 | 4 | 0 | 1 | shared desktop | signing: yes |
| F2b | 1 | 4 | 0 | 1 | shared desktop | signing: yes |
| F2c | 1 | 4 | 0 | 1 | shared desktop | signing: yes |
| F2d | 1 | 4 | 0 | 1 | shared desktop | signing: yes |
| F3 | 4 | 31 | 16 | 14 | CSV desktop, shared desktop | chartdrag: yes, chartmatrix: yes, chartwidth: red on the app, dropaim: red on the app, viewer: yes |
| F3a | 2 | 0 | 0 | 0 | shared desktop | chartdrag: yes |
| F3b | 2 | 0 | 0 | 0 | shared desktop | chartdrag: yes |
| F3c | 1 | 0 | 0 | 0 | shared desktop | chartdrag: yes |
| F3d | 2 | 0 | 0 | 0 | shared desktop | chartdrag: yes |
| F3e | 1 | 0 | 0 | 0 | shared desktop | chartdrag: yes |
| F3f | 2 | 0 | 0 | 0 | shared desktop | chartdrag: yes |
| F3g | 1 | 0 | 0 | 1 | shared desktop | chartdrag: yes |
| F3h | 2 | 0 | 0 | 2 | shared desktop | chartdrag: yes |
| F3i | 8 | 0 | 0 | 8 | shared desktop | chartdrag: yes |
| F4 | 4 | 0 | 0 | 0 | CSV desktop, shared desktop | viewer: yes |
| F4a | 2 | 2 | 0 | 0 | shared desktop | chartdrag: yes |
| F4b | 2 | 2 | 0 | 0 | shared desktop | chartdrag: yes |
| F4c | 2 | 2 | 0 | 0 | shared desktop | chartdrag: yes |
| F4d | 2 | 2 | 0 | 0 | shared desktop | chartdrag: yes |
| F4e | 2 | 2 | 0 | 0 | shared desktop | chartdrag: yes |
| F5 | 6 | 8 | 0 | 2 | CSV desktop, shared desktop | chartdrag: yes, viewer: yes |
| F7 | 2 | 12 | 0 | 6 | shared desktop | charttools: partly |
| F9 | 4 | 4 | 0 | 0 | shared desktop | charttools: partly, viewer: yes |
| F9b | 0 | 2 | 0 | 0 | shared desktop | charttools: partly |
| F9c | 0 | 2 | 0 | 0 | shared desktop | charttools: partly |
| F10 | 2 | 2 | 0 | 0 | shared desktop | charttools: partly |
| F11 | 2 | 6 | 0 | 0 | CSV desktop, shared desktop | charttools: partly, viewer: yes |
| G1 | 3 | 6 | 0 | 0 | CSV desktop, phone (shared), shared desktop | header: yes |
| G2 | 3 | 6 | 0 | 0 | CSV desktop, phone (shared), shared desktop | header: yes |
| G3 | 2 | 4 | 0 | 0 | phone (shared), shared desktop | header: yes |
| G4 | 2 | 6 | 0 | 1 | phone (shared), shared desktop | header: yes |
| G5 | 1 | 2 | 0 | 0 | shared desktop | header: yes |
| G6 | 0 | 1 | 0 | 1 | shared desktop | header: yes |
| G6a | 1 | 2 | 0 | 0 | shared desktop | header: yes |
| G6b | 3 | 3 | 0 | 4 | shared desktop | header: yes |
| G6c | 1 | 2 | 0 | 0 | shared desktop | header: yes |
| G7 | 2 | 4 | 0 | 0 | shared desktop | header: yes |
| G8 | 1 | 2 | 0 | 0 | shared desktop | header: yes |
| M1 | 2 | 3 | 0 | 1 | shared desktop | experts: yes |
| M2 | 2 | 7 | 0 | 0 | phone (shared), shared desktop | experts: yes |
| M3 | 1 | 5 | 0 | 0 | shared desktop | experts: yes |
| M4 | 1 | 5 | 0 | 0 | shared desktop | experts: yes |
| M5 | 1 | 2 | 0 | 1 | shared desktop | manage: yes |
| M6 | 1 | 3 | 0 | 0 | CSV desktop | problems: yes |
| M7 | 1 | 5 | 0 | 0 | shared desktop | seasons: partly |
| M8 | 3 | 2 | 0 | 1 | shared desktop | seasons: partly, seasonsused: red on the app |
| M9 | 7 | 6 | 0 | 3 | shared desktop | seasons: partly, seasonsused: red on the app |
| M10 | 7 | 4 | 0 | 1 | shared desktop | seasons: partly, seasonsused: red on the app |
| M11 | 1 | 2 | 0 | 0 | shared desktop | manage: yes |
| M12 | 1 | 3 | 0 | 1 | shared desktop | disaster: partly, restore: partly |
| M12a | 2 | 8 | 0 | 0 | CSV desktop, shared desktop | backup: yes, restore: partly |
| M12b | 2 | 2 | 0 | 0 | CSV desktop, shared desktop | backup: yes, restore: partly |
| M12d | 1 | 4 | 0 | 2 | shared desktop | restore: partly |
| M13a | 1 | 2 | 0 | 0 | CSV desktop | backup: yes |
| M13b | 1 | 2 | 0 | 0 | CSV desktop | backup: yes |
| M13c | 1 | 2 | 0 | 0 | CSV desktop | backup: yes |
| M13d | 1 | 2 | 0 | 0 | shared desktop | restore: partly |
| M14 | 5 | 4 | 0 | 0 | shared desktop | manage: yes |
| S2 | 1 | 2 | 0 | 0 | shared desktop | scoutplayers: partly |
| S4 | 3 | 5 | 0 | 0 | CSV desktop, shared desktop | dragaim: no, scouting: partly, viewer: yes |
| S5 | 1 | 12 | 0 | 10 | shared desktop | cardboxes: red on the app, scouting: partly |
| S6 | 3 | 4 | 0 | 0 | CSV desktop, shared desktop | scouting: partly, viewer: yes |
| S7 | 4 | 2 | 0 | 0 | CSV desktop, shared desktop | scouting: partly, viewer: yes |
| S8 | 3 | 4 | 0 | 0 | CSV desktop, shared desktop | scouting: partly, viewer: yes |
| S9 | 0 | 12 | 0 | 12 | shared desktop | cardboxes: red on the app |
| S10 | 8 | 8 | 0 | 6 | shared desktop | merge: yes, scoutplayers: partly |
| S11 | 1 | 2 | 0 | 0 | shared desktop | scouting: partly |
| S12 | 1 | 3 | 0 | 0 | shared desktop | scoutplayers: partly |
| S14 | 3 | 3 | 0 | 1 | CSV desktop, shared desktop | scouting: partly, scoutplayers: partly, viewer: yes |
| S15 | 1 | 8 | 0 | 1 | shared desktop | boards: yes |
| S16 | 3 | 2 | 0 | 0 | CSV desktop, shared desktop | boards: yes, viewer: yes |
| S17 | 1 | 3 | 0 | 0 | shared desktop | boards: yes |
| S18 | 1 | 2 | 0 | 0 | shared desktop | boards: yes |
| S19 | 1 | 2 | 0 | 0 | shared desktop | ownership: partly |
| S20 | 1 | 3 | 0 | 0 | shared desktop | ownership: partly |
| S21 | 2 | 1 | 0 | 0 | shared desktop | boards: yes |
| S22 | 0 | 2 | 0 | 0 | shared desktop | ownership: partly |
| S23 | 9 | 20 | 0 | 6 | shared desktop | settings: yes |
| S23a | 3 | 3 | 0 | 1 | CSV desktop, shared desktop | viewer: yes |
| U1 | 3 | 3 | 0 | 0 | shared desktop | udfa: yes |
| U2 | 1 | 1 | 0 | 0 | shared desktop | udfa: yes |
| U3 | 1 | 4 | 0 | 2 | shared desktop | udfa: yes |
| U4 | 1 | 1 | 0 | 0 | shared desktop | udfa: yes |
| D (connection, pages) | 0 | 0 | 7 | 3 | shared desktop | draft: yes |
| load | 0 | 0 | 8 | 0 | shared desktop | fullsize: no |

Rows of the inventory with no test carrying their id: M12c old-app file, questions and ticks, S1 switch board, S3 select player, card prev/next, S13 add players, CSV/template, S23b App team, S23c Picks per round, S23d Who can fill whose slot, S23e Line-up: tick, add, remove a name, S23f Positional value, S23g Draft board columns, S23h Matrix link, S23i each reset to default, U1a Sign UDFA, U1b Sign, No Team, U1c Minicamp Invite, F1 chart selector, visibility, F6 import positions / sync from stages, F8 auto-fetch / paste depth chart, F9a Take official, R1 review: pick a match, R2 review: New player, R3 review: Card, R4 review: leave a line out, R5 review: back to entry, confirm, C1 open card: click, right-click, long press; board, Picks, Your picks, Signed, C2 edit from card: opinions on Draft/UDFA, facts on Roster/FA, remarks (also old season), T1 template downloads: Add Players, Roster, FA, T2 position suggestions; Enter in Add Players rows, A1 address ?board (other season), ?player, ?matrixUrl (unsafe), ?help
