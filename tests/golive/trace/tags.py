import re,sys
# tag: (spec rules, guide descriptions) - one short label per testable statement, "; " between.
T={}
def t(tag,spec,guide): T[tag]=([x for x in spec.split('; ') if x],[x for x in guide.split('; ') if x])
t('navigation','five stages; any view can be linked and comes back; works on a phone','five phases table; switch tabs; help per tab')
t('help','a Help button explains the app','More > Help for a phase')
t('sign-in','experts sign in by invitation, everyone else is a viewer; where nobody can sign in all are viewers','viewers and experts; signed-out expert link')
t('viewer-charts','a viewer changes nothing published, keeps own version locally','')
t('viewer-scouting','','')
t('viewer-settings','','')
t('viewer-over-updates','experts\' season carries the viewer\'s changes on top','')
t('viewer-storage','a file backend is read-only, changes stay in browser','work only in this browser; browser can lose it; home screen app on iPhone')
t('experts-admins','only an admin invites and withdraws; only an admin makes or removes admins, not self; withdrawn expert kept, marked deactivated','manage experts; cannot remove yourself; removed expert\'s private boards seen; Your Name')
t('saving','work survives closing the browser; a failed save is visible and work is kept; changes reach others without reload','saved as made; where saved; Saving...; unsaved retrying; could not save; refused; not being kept; Save to a file does not send')
t('player-card','opens by secondary click or long press, also FA and Roster; numbers and three bullet lists; every author\'s evaluation, grouped kind-author-year; read-only outside Scouting until pencil','card fields table; how to open; colours and marks on cards')
t('player-facts','facts are global: name, school, matrix, draft year, round, pick, team; base position global, board override local; matrix link where scores exist, address configurable','matrix numbers same on every board; link below them')
t('remarks','remarks belong to a person and a season, follow the player; on a frozen board keyed to the season worked in; not streamed, current on opening a card','write notes; everyone reads your notes; press pencil on Draft/UDFA')
t('add-players','bulk entry form, CSV feeds it; position free text with suggestions, row dropdown; unmatched row goes to cut; arrives unranked','Add Players steps; + Add Candidate; Position and Roster Position; Draft unranked; Sign unranked')
t('review-matching','verification step, nothing written until submitted; collisions block and offer the card; namesakes allowed if position, school or season differ; an import by an expert is reviewed first','check each match; nothing saved before submit')
t('merge-delete','same name, school, compatible position proposes one player, never by itself','delete only if nobody ranked or wrote; clear your own opinions')
t('scouting-ranking','grouped list by position, school, round; ranking left on computer, grouped only on phone; filter unranked; drag reorders; typing a rank shifts others, no shared rank; unranked shown ???, not worst; every board has every player; ranks derived from position; four tags, star in file = like','what you see; phone shows groups; rounds and tiers; switch boards; regroup/filter; rank by drag, total rank, round and tier; tag a player')
t('boards','owned: only holder writes; orphaned: any expert claims; shared: role to write; visibility per board, default experts; consensus has no author; deactivation releases, reactivation takes back','start own board; copy keeps ranking and tags not notes; only current season; Rename; Delete this board; Reset Scouting; choose who sees; create for another expert; release ownership; maintain shared board')
t('chart-view','FA is extended offseason roster, same layout; FA zones: 53, cuts, one reserve, no IR; Roster: 53, practice squad, IR, cuts; colours carry meaning','rows and spots; Projected 53; Reserve; Cut Panel; Needs; name colours; status label; roster columns; counters')
t('chart-move-spot','players move by drag; specialists like others','move by drag to a spot or row')
t('chart-move-lists','IR marks injured, leaving makes active','')
t('chart-drop-aim','compatibility and line-up decide where one can stand','')
t('chart-drag-matrix','','')
t('chart-rows','','reorder rows; change spots; remove position; take back')
t('chart-versions','own version of every stage; one official FA and roster, published by role, button and confirm; take official: others to cuts; fill gaps touches nothing placed; see official moved: who and when; no own version shows official read-only, first change forks; roster visibility like boards','yours/official/shared buttons; Take official; Fill gaps; follows official until first change; choose who sees; publish: maintain, make official, release')
t('chart-fill','FA starts from last closing roster; fill from earlier stages only adds; no place goes to cuts; personal roster built from own draft','Import Positions from Roster; FA never changes roster; Sync adds; Sync only empty spots; full row goes to similar')
t('data-files','single-stage CSV opens in spreadsheets; remarks in the row with Remarks:; depth chart export has no gaps; an imported file is taken as correct','Import Candidates CSV replaces; Export and template; Import Roster CSV; Paste Depth Chart Source; Export Roster CSV; Export Board CSV')
t('draft-board','columns positions, rows rounds and tiers; gone players hidden, empty tier collapses; focus view shows all; picks per round set by expert, per season','columns and rows; Remaining; Picks; Your picks; best available border; Full Board; phone panels and zoom; Edit Board moves; Export Board Image; Update Our Picks')
t('draft-picks','click takes a player; only the most recent pick undone; no vacant or renumbered picks; earlier pick corrected by swap; reset clears picks, says how many; carried player stays in roster on undo','click to draft; Undo; correct with swap; Reset Draft keeps signings; Export and Load Picks')
t('draft-lead','one writer: claim and release lead; everyone follows by default; own draft is a decision, stays local, starts where followed; switching loses nothing; releasing leaves picks; only admin releases another\'s lead','follow official; run private; follow back keeps draft; continue official as private; lead official; hand over; private draft on all devices')
t('udfa','UDFA shut until draft done; sign unranked too, to any team; others\' drafts and signings not shared','starts after last pick; board and Signed; counter own team; no signing while following; Sign UDFA; No Team; Minicamp; export/import signed; reset signings; whose signings')
t('seasons','old seasons stay and feed next; rolling over per expert, first creates; creates consensus and official boards; show season moved by admin only; boards freeze when owner leaves; own FA/roster editable only in own season; older official boards locked once viewers see newer; roll back wipes own roster and FA, rankings stay; season removed when last leaves, with warning; viewer may start a season','older read-only, notes allowed; look at older; roll over; roll back; going back deletes; viewer-only season; Work in year; rankings stay, last expert leaving')
t('backup-restore','whole session exported and restored as one file; admin restores others\' boards as unclaimed copies, never overwrites','Download backup; Import backup; CSVs no replacement; viewer import and Back to live; backup holds emails; differences listed, missing ticked; restore own only, never deletes; permanent storage')
t('undo-reset','Undo in every stage, for that stage; reset and scrapping cannot be undone and warn first','undo or reset table; resets only own work, backup offered')
t('settings','positions tables global, editable','Settings menu item')
# tests: first match wins, on "file | describe › title"
M=[('viewer-over-updates',r'viewerhides'),
('viewer-charts',r'viewer\.spec.*(Free Agency|Roster)'),
('viewer-scouting',r'viewer\.spec.*Scouting'),
('viewer-settings',r'viewer\.spec.*Settings'),
('help',r'G2 '),('sign-in',r'G3|G4 sign in|G3, G4|G4 sign out|G5 '),('saving',r'G4 sign out|G6|G7|G8|waiting pick|Retry|two pages of one lead'),
('backup-restore',r'restore\.spec|backup\.spec|oldfile|M11|M12|M13|disaster|a backup is written'),
('undo-reset',r'M14'),
('navigation',r'G1|A1 |full size: .* comes up'),
('experts-admins',r'M1 |M2|M3|M4|M6'),
('seasons',r'M7|M8|M9|M10|an old season|seasonsused|used\.spec|season rolls over'),
('chart-versions',r'F1|F9|F10'),
('boards',r'S1 |S15|S16|S17|S18|S19|S20|S22|M5|Rename'),
('data-files',r'F7|F8|S21|T1 '),
('remarks',r'C2.*note'),
('player-card',r'C1|C2|S3 '),
('player-facts',r'S9 |S8 |cardboxes.*S9'),
('remarks',r'S7|[Nn]ote '),
('merge-delete',r'S10|S11'),
('review-matching',r'R[1-5] '),
('add-players',r'S12|S13|T2|F2[a-d]|D2 |R4 '),
('scouting-ranking',r'S2 |S4|S5|S6|S14|cardboxes.*S5|Scouting by finger'),
('chart-fill',r'F6'),
('undo-reset',r'F11|F5 bad: Undo'),
('chart-drag-matrix',r'chartmatrix'),
('chart-drop-aim',r'dropaim|chartwidth'),
('chart-rows',r'F4|F5'),
('chart-move-lists',r'F3[c-h]\b'),
('chart-move-spot',r'F3|chartdrag|charts\.spec'),
('chart-view',r'chartwidth'),
('settings',r'settings\.spec'),
('draft-lead',r'D8|D9|follower'),
('udfa',r'U[1-4]|udfa\.spec'),
('draft-board',r'D5|D7|D10|D11|dragaim'),
('draft-picks',r'D1 |D3|D4|D6|D12|draft night'),
]
tests=[l.strip() for l in open('tl.txt')]
got={k:[] for k in T}; none=[]
for x in tests:
    for tag,rx in M:
        if re.search(rx,x): got[tag].append(x); break
    else: none.append(x)
if 'none' in sys.argv: print('\n'.join(none)); sys.exit()
if 'show' in sys.argv: print('\n'.join(got[sys.argv[2]])); sys.exit()
for k,(s,g) in T.items(): print(f"| {k} | {len(s)} | {len(g)} | {len(got[k])} |")
print(f"| total | {sum(len(s) for s,g in T.values())} | {sum(len(g) for s,g in T.values())} | {sum(map(len,got.values()))} | unmatched {len(none)} of {len(tests)}")
