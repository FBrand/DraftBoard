# DraftBoard — User Guide

DraftBoard follows one NFL offseason from the end of a season to the day the
roster gets cut to 53. It is built to be **shown**: the board is what your
audience watches while you talk, so everything here is meant to be operated
live without breaking your train of thought.

Everything is saved as you go — close the tab, come back, and your work is where
you left it. On the **shared** version experts sign in and publish; everybody
else is a **viewer**, and whatever a viewer changes stays in their own browser.
Where nobody can sign in, as in the version that reads its data from files,
everybody is a viewer.

---

## The five tabs

The tabs across the top are the offseason in order. You can move between them
freely and go back at any time; nothing locks.

| Tab | What it is for |
| --- | --- |
| 💰 **Free Agency** | Who you have, where you're thin, and who you're considering |
| 🔎 **Scouting** | Building your draft board — ranking, tiering, tagging |
| 📋 **Draft Board** | The official draft: making picks, tracking the run |
| 🪧 **UDFA** | Signing the players who went undrafted |
| 🏈 **Roster** | The 53-man depth chart, practice squad and IR |

---

## Starting a session

Everything below lives in the **Manage** menu, at the top right. It used to be
called Session; it holds the season stack too now, and a season outlasts any
session.

**Manage → Reset Season** puts your own work of the season back, stage by stage:
free agency to the official one, the roster and the draft and the signings empty,
your scouting boards replaced by one empty board. Tick what you want; a backup is
offered first. Official work, shared boards, the official draft and other people's
work are never touched. Each screen's More menu has the same for its own stage.
**More → Delete this board** removes one of your boards, ranking and tags, after
asking.

**Manage → Your Name** (experts) sets what others see you called: your first name
until you say otherwise. A board made for you in a new season is called by it.

**Manage → Discard my changes** throws away everything this browser keeps of its
own, after asking. What is published stays, and is what you see again.

**Manage → Backup** holds both ways: **Download backup** and **Import backup**.
A backup file has all the data you can see,
your own changes over it, your drafts and your settings, though not which tab is
open or focus mode. It is the same kind of
file on every version, and **Import backup** reads it on any of them. The
per-tab CSV exports are separate and narrower.

- What an earlier export already read is not read again; after exporting, the
  app says how old the oldest part is when it is more than a day old.
- If something could not be read, the file and the app say so.
- An expert's file holds the invited experts' e-mail addresses. It does not hold
  other experts' private boards: each backs up their own.

**Importing when you are not signed in:** the file's own changes become yours,
also in a browser that lost everything. Its copy of the published data is left
aside while the current data can be read. If it cannot, or you tick the box, the
app shows the file's data instead and says so at the top, with **Back to live**.
Nothing you do then is published.

**Importing as an expert** puts published work back into the database. The app
lists each place that differs and you tick what to restore:

- What is **missing** is ticked. What is **different** is not: it has most likely
  been changed since the file was made.
- You restore your own boards, charts, remarks and draft. A board belongs to
  whoever holds it now, whatever the file says.
- An **admin** also restores seasons, players, settings, the shared board, the
  official charts and other experts' missing boards. Those come back held by
  nobody, under their author's name, to be claimed.
- Only the season you work in can be written; open an older one first. A season
  the database lacks is an admin's to restore before anybody's work in it.
- Nothing that the database holds beyond the file is deleted.

**Files from the old app** that ran entirely in your browser can be imported too.
What you had changed there becomes your own work. Signed out, the app says what
it took; signed in as an expert, you get the list of places. Your changes to the
shared board stay unticked, and only an admin can write them. The app asks about
every player it cannot match for certain. Corrections you made to players there,
and players you had removed, are listed and unticked.

An old app's file needs the published players to compare against. With an empty
database, an admin first restores a newer backup file or runs the setup script.

A session file from an older version may name players without saying which
player is meant. Importing one first lists those names and asks who each is;
nothing is replaced until you confirm, and a line you leave out is removed.

**Manage → Seasons…** is the season stack. One season is *current* and
writable; the ones under it are kept and read-only, because a board is the
record of where somebody had a player at the time and history does not get
edited. Opening an old season shows it with a banner saying so — you can still
add evaluations, because what you know about a player keeps growing after the
board that ranked him is done.

**Rolling over** starts a new year. Last season freezes and stays. The new one
begins where an offseason begins: last season's roster becomes free agency's
candidate pool, and the new roster keeps that roster's shape — its position
rows and slot counts — and none of its players, because the 53 is what the
offseason produces rather than what it starts from. Each expert moves on
their own: you get an empty board, and the shared one is made if nobody has yet.

The first expert into a season also creates its official boards, if the season
left had an official roster: official free agency starts as that roster, and the
official roster starts with the same position rows and nobody in them.

A viewer can start a season too. It is theirs, kept in their browser. Once the
experts' season of that year exists, or the files bring it, the two are one
season: what is published, with the viewer's own changes on top.

**Rolling back** takes you to the previous season and asks first. Your roster
and free agency for the season you leave are wiped, because they build on the
earlier roster. Players and rankings stay. When the last expert leaves, the
official roster and free agency and the draft picks are wiped too, and the
season is hidden. For a viewer, rolling back removes only what is theirs: a
season only they have goes entirely; from a published one their roster, free
agency and draft go, and what they placed and tagged on boards stays.

On the shared version the **show** is in one season: what the official draft runs in
and the audience sees. Only an admin moves it (**Make it the show's**), and only
an admin can roll back in a way that removes the show's season.

---

## Is my work saved?

Whether your work goes to a database or stays in this browser (see *Where your
work is kept*), the app writes it to storage, and storage can refuse — a full disk is the usual reason.

Most of the time there is nothing to see. When there is, a small marker appears
next to the Manage menu:

- **Saving…** — in passing, and not worth reading.
- **N unsaved — retrying** — your changes are on screen and have not reached
  storage. The app keeps trying, waiting a little longer each time.
- **N unsaved — could not save** — it has stopped trying.
- **Changes are not being kept** — this browser's storage will not take them.

In either of the last two it offers **Try again** and **Save to a file**.
"Save to a file" is the session export, and it is the one thing that does not
need storage to be working. Take it.

The file is a record of changes that have not reached the database: importing it
does not send them.

Your changes are not thrown away when a save fails, and they survive a reload —
the app remembers what it still owes and picks up where it left off. But
nothing leaves the machine until it is sent, so if the marker is red before a
show, get it saved first.

---

## Experts and admins

On the shared version, **Manage → Manage Experts** lists who may publish. Some
experts are **admins**: only they can invite or remove experts, make or unmake
other admins, move the show to another season, and release the draft lead of
somebody who is away. Nobody can remove themselves, so one admin always remains.

The **shared board**, the **official roster** and the **official free agency
board** each have one **maintainer**. Only the maintainer changes the shared
board or publishes that official version; everybody else reads it. An expert
takes the role with **Maintain it** and gives it up with **Release**. An admin
can release somebody who is away. While nobody holds a role, nothing is
published under it. Where nobody can sign in there are no maintainers, and no
**Make official**.

## 🔎 Scouting — building a board

This is where most of the work happens. A **board** is one person's ranking of
the class. The app ships with **Consensus** and one per analyst, and you can
make more — they are genuinely different boards, not different views of one
list. Switch between them with **BOARD** beside the title; past three boards the
personal ones move into a dropdown so the bar stays readable.

The screen reads left to right: your **ranking** in order, the same players
**grouped**, the ones the grouping can't place, and the card for whoever is
selected. On a phone you get the grouped list alone.

### Reading the board

**GROUP BY** arranges the same players three ways — by **position**, by
**school**, or by **round**. It changes how they are laid out, never where
they sit. Click a group header to collapse it.

Each grouping leaves somebody out, and that is the point: grouped by school
it's the players with no school recorded, by round the ones nobody has ranked,
by position the ones nobody has labelled. They get their own **Unmatched**
column, and each row says what it's missing — a worklist of gaps worth filling.

### Ranking a player

Every player sits in a **round** and a **tier** inside it (shown as `2.1`,
`2.2`, and so on), and has a position within that tier. Three ways to move him:

- **Drag him by the ⠿ handle** in the ranking column on the left.
- **Type a total rank** on his card. This is a *move*, not a label: he takes
  that slot and everyone between his old and new spot shifts by one. Two
  players can never end up sharing a rank.
- **Set his Round and Tier** on his card to re-tier him.

**Total Rank** and **Position Rank** are counted off the board itself, so they
can never disagree with where a card actually sits.

The **board** buttons and the **group by** drop-down are at the top. **More → Rename Board…**
changes the name of the board on screen, and **Claim This Board** and **Release
Ownership** are in the same menu.
An expert is offered it for a board they may change; a viewer only for a board
they made in their own browser. Links to it keep working.

### Making or copying a board

**More → New Board…** takes a name and what to start from: empty, a CSV file or
one of the season's boards. **More → Copy this board…** is the same window,
already set to the board on screen. A copy takes the places, the order within a
tier, the tags and your reading of positions; remarks belong to the person who
wrote them and stay where they are. Both are offered only while the season on
screen is the one you work in.

**A viewer changes only boards they made.** The experts' boards can be read,
exported and copied; to move or tag a player, copy the board first. Remarks are
your own and can be written on any player.

On the shared version an expert also chooses the **author**, among the experts
who have signed in, and who can see the board. A board made for another expert
is held by nobody until they claim it. A viewer's board is their own and stays
in their browser.

A file is not written straight onto the board: its players are listed as in Add
Players, each under *Who is this?*, with the tier, tag, remarks and scores the
file gave. The board is made when you confirm; cancelling leaves no board.

### Importing a roster or a candidate list

**More → Import Roster CSV…** on the Roster, and **Import Candidates CSV…** in
Free Agency, list every line of the file before anything happens. Each line says
whether the player is already known, new, or needs you to say who is meant (see
*Who is this?* below). **Leave this line out** drops one. Nothing is written
until you press **Import**; Cancel leaves both the chart and the player list as
they were.

Importing **replaces who is on the chart**. The chart's rows and their number of
spots stay as you set them up, so set those up first: a line whose spot the chart
does not have goes to **Cuts**, and the import tells you how many will.

### Unranked players

A player someone else has ranked and you haven't is **unranked** on your board,
not missing from it — he shows as `???`. That is deliberate: he has to be on your
board for you to disagree about him.

Unranked players show in **Scouting** only. The Draft and UDFA boards and their
lists leave them out until you place them.

**Unranked** is one of the filters in the top bar, alongside the tags.

### Tags and remarks

Click a player to tag him — **Like** ★, **Avoid** ❗, **Monitor** 🔎 or
**Injury** ✚. A star in a rankings file becomes a Like, so the star and the tag
are one mechanic rather than two that can disagree. In a spreadsheet the tag
column takes either the symbol or the word.

On a player's card you can record **strengths (+)**,
**weaknesses (−)** and **notes (•)**. These belong to the person who wrote
them, not to the board, so they keep growing across seasons — a note you made
two drafts ago is still on the player's card today. Everywhere except Scouting
they sit behind the **✎** pencil, so a card you opened to read can't collect a
stray keystroke mid-broadcast.

A player nobody has touched can be deleted. Once he has been placed, tagged or
written about, he can't — the card tells you which boards hold him and offers
to clear **your** opinions instead. Deleting was never meant to be a way to
lose somebody else's work.

**Strengths, weaknesses and notes are shared, not private to one board.**
They belong to you, not to any one board — the same note follows a player
across every season you've watched him — so they're always visible to anyone
who can see your work, the same as everything else right now. If a note
itself is something you're not ready to share, don't write it yet.

### Adding a player who isn't in the file

**+ Add Players** in Scouting is the only way to create a player who is in no
rankings file — late declarations, risers, anyone missed. Type rows in by hand
or paste a CSV; either way you land on the same verification step, and
**nothing is saved until you submit it**. An import is a proposal, not a bulk
write.

The form starts with three rows and adds another as soon as you type in the last.

An added player arrives **unranked** and is not marked as special in any way.
From that point he is just a player: edit him, tag him, rank him, draft him
like any other.

### Who is this?

Everywhere a player comes in — Add Players, the add, sign and swap forms, and
the roster, free agency, UDFA and picks imports — the app shows who you might mean,
best match first, with position, school, NFL team, draft year and how good the
match is. **New player** is at the top.

- The same name, position, school and draft year is a **perfect match**. It is
  already selected, and only changing name, position or school releases it.
- With any other candidate **you choose** before you can go on. With none, he is
  new.
- Choosing a player fills in the fields from his record. Changing his name,
  position or school then makes him a new player; filling in something his
  record lacks does not.
- In Scouting, and when drafting or swapping, **Position on this board** keeps your own reading where it
  differs from the player's record, and changing it keeps the player chosen.
- A completely different name is never offered, and neither is somebody whose
  draft year is more than a year from the one you are adding.

Two players may share a name as long as the position, school or draft year
differs, or one of them has no draft year.

### Settings

**Team** is whose offseason you are working on. Until you choose one it is the
app's team, which an admin sets; an expert's starts from it and is then theirs on
all their devices. Adding players to your roster or free agency never changes
their club. The draft and undrafted signings record your team, and **Make
official** on the roster gives everybody on it the maintainer's team.

**Scouting → Settings** holds the **positional value** order and the
**athletic matrix** weights. Both are global rather than per board: if analysts
disagree about what a position is worth, that belongs in where they place
players, not hidden in a default that quietly makes their boards differ.

It also holds two tables about positions:

- **Who can fill whose slot** — pairs like `OT/IOL`. A tackle who can play
  guard is a fact about football rather than about one player, so it is stated
  once. Used when placing somebody on a depth chart, and when asking whether
  two entries might be the same man.
- **Where each name lines up** — names against depth-chart spots, ticked, one
  table for offense and one for defense. A group such as *OL* is a name ticked
  for every line spot: a file that says *OL* has not said tackle or guard, so he
  goes wherever there is most room. You can add a name of your own. Special
  teams have no table.

Neither table changes **who** a player is. That **EDGE** and **LDE** are the
same man is built in: a tick that stopped it would quietly create a second
record for him.

---

## 📋 Draft Board — the official draft

Position columns across, rounds and tiers down. Click a player to draft him.

A player you have just drafted stays in the list for a moment before he
disappears. That is on purpose: without it, the list closed up under your
cursor and a second click — or a slightly long one — took the next man down
instead.

- **Normal view** hides drafted players and collapses emptied rows, so what's
  left is what you see.
- **⛶ Full Board** shows everyone, dimming the players already gone.
- You **follow** the published draft, on the shared version the lead's picks as
  they are made. **Draft on your own** starts your own version from where it had
  got to; nobody else sees it. Signed in as an expert, it is kept in the database
  and is there on your other devices; otherwise it stays in this browser.
  **Follow the official draft** switches back, and
  yours is kept. All of these, and claiming or releasing the lead where you can
  sign in, are in the Draft Board's **More** menu. To begin yours again instead,
  use **Start yours again from here** while following. In a season only you have,
  there is nothing to follow and you draft straight away.
- **Undo** takes back the latest pick, as often as you press it.
- **⇄** on a pick in the list swaps the player taken there, keeping the number.
- **Reset Draft** (under More) clears every pick, after telling you how many.
  Undrafted signings stay; **Reset UDFA Signings** on the UDFA tab clears them.
  Like every reset it offers to save a backup first.
- **+ Draft Unranked Player** takes somebody who isn't on the board, unranked
  players included.
- Your own picks run along the bottom — scroll them with the wheel. UDFA
  signings are not among them; those belong to the UDFA tab.
- **More → Save Picks / Load Picks** writes this draft's picks to a CSV and
  reads them back, listing every pick under *Who is this?* before anything
  changes. That is the *picks*, not the whole app — Manage in the tab
  bar is the one that covers every stage.

**✎ Edit Board** makes the board itself draggable during the draft, because a
player rises on the Friday night and the board has to say so before you are on
the clock. Drop a card:

- **on empty space in a cell** to move him to that round and tier;
- **on another player** to put him directly above that man;
- **in a different column** to change his position **on this board**. His name
  and his school are facts and are the same everywhere; his position is a
  read, and analysts disagree about it — Rueben Bain Jr. sits at DL.3T on one
  board and EDGE on another. Moving him here says what *you* think, and leaves
  everybody else's board alone.

It is off by default. Mid-draft, a stray drag is expensive.

On a phone, the **−** and **+** at the bottom shrink the board to show more
positions at once, on the Draft and UDFA tabs.

Each pick records the year, the overall pick number and the team. The **round
is never guessed from the pick number** — compensatory picks make that
arithmetic wrong from the third round on, and a confidently wrong round is
worse than a blank one.

---

## 🪧 UDFA

Once the last pick is in, the UDFA tab opens. It is the same board grid showing
exactly who is left, so priority free agents are picked off the same list you
spent the spring building.

Clicking a player opens a **signing form** rather than signing him outright —
a signing records a club and a league-entry fact, and that shouldn't happen on
one click during a broadcast. It arrives prefilled with what the app already
knows, including his school.

- **Sign UDFA** signs him to the team in the Team field.
- **Sign · No Team** marks him signed but unassigned, for when the club isn't
  settled yet.
- **Minicamp Invite** records an invitation rather than a signing.

Everyone you have signed shows in the **Signed** panel on the right — the board
shows who is *left*, so without it your own signings would vanish the moment
you made them. The counter counts your team's, not the league's, and
**More → Export / Import Signed UDFAs** moves them as CSV.

---

## 💰 Free Agency and 🏈 Roster

Both are depth charts: position rows. The roster has slots for the 53, the
practice squad, injured reserve and cuts; free agency has a projected 53, a
reserve pool and cuts. Drag players between slots and rows; drag a row to reorder
it.

**Free Agency** holds *candidates* — people you are considering — and flags
which positions are still short-handed by reading your actual roster. It never
writes to the roster on its own.

**Roster** is the real thing. **More → Sync from FA/Draft/UDFA** pulls in your draft
picks, UDFA signings and FA choices, filling empty slots only: it never
overwrites a slot you have already filled and never removes anyone. Run it as
often as you like — after the draft, again after UDFAs, again later — and your
hand edits survive every time.

Sync puts a player in a free 53-man slot of his own row. If those are full, he
goes to a free slot in a compatible row (an **OT** to guard), and the notice
names him. A kicker, punter or long snapper whose spot is taken goes to the cut
panel.

### Looking at somebody else's

With a shared database, the buttons at the top of each of the two screens
switch between **yours**, the **official** one and another expert's. Theirs and
the official one are to look at: nothing there can be changed, and your own is
untouched. To take the official one over, use the buttons on your own screen.

Beside it an expert chooses who sees theirs, for each screen separately:
**Experts only** (the default), **Just you**, or **Everyone**. Somebody appears
among them once they have a version of their own. As with boards, the
private version of an expert who has been removed becomes visible to the other
experts.

### What he plays, and where he lines up

Signing or adding somebody asks for two things side by side, and **either one
on its own is enough** — the empty one takes the other's value.

- **Position** is what he plays. It goes on his record: OT, WR, EDGE.
- **Roster Position** is a dropdown of the rows your depth chart actually has,
  and it is where he stands: LT, WR.Z, DL.3T.

Most of the time they are the same word and you fill in one. Where you leave the
dropdown empty, the position tables pick the row: an **OT** goes to whichever of
**LT** and **RT** has fewer players. Choose the row yourself when the side
matters. A position no row takes puts him in the **cut panel**, with a notice.

So signing an OT at left tackle leaves him an OT who is standing at LT, rather
than quietly rewriting what he plays.

Both import and export CSV, so a roster can be bulk-edited in a spreadsheet.

---

## Working with spreadsheets

Every stage moves data as CSV, and the formats are meant to be typed in Google
Sheets by hand — if a file only has to reach the app, that is all you need to
write. Free Agency and Roster offer a **Download CSV Template** next to their
import, so you never have to guess the columns.

Every file begins `id, name, position, school`. The `id` is what the app knows
a player by: an exported file carries it, so importing it again finds the same
players without asking. A file you type yourself needs no `id` column.

Scouting has one way in and two ways out. **+ Add Players** is the way in: type
players by hand, or import a CSV — the **Download template** button inside that
modal gives you the exact columns. Whichever you use, you land on the same
verification step, and **nothing is written until you submit it**.

The columns are `id, name, position, school, tag, round, tier, rank,
matrixTotal, matrixPosition, evaluation`. Only the name is required. The evaluation cell
holds remarks, one per line, marked by the symbol:

```
Remarks:
+ Elite arm talent
- Footwork under pressure
• Two-year starter
```

The `Remarks:` prefix on the first line matters: without it, a cell starting
with `+` or `-` is treated as a formula by Sheets and Excel and the contents
are mangled. Lines with no symbol are kept as notes, and any of the dashes a
word processor might produce counts as a weakness.

An import **adds to** the board rather than replacing it. Each row is checked
as under *Who is this?*; a player already on the board gets his tier, tag and
remarks from the row. Players you leave out of the file are left alone.

A worked example is already loaded. The seven Chiefs picks from the 2026 draft
carry ten to fourteen remarks each in Dan's name, taken from Bleacher Report's
scouting reports — open **Mansoor Delane** to see what a filled-in player looks
like.

**Export Board CSV** writes the same columns back out, so a board round-trips.
Boards have names, and the address of an open one can be sent to somebody else. **New Board…** also reads the
short `group,name,position` form.

**Roster and Free Agency** have one line per player:
`id, name, position, school, spot, zone, arrival, previousTeam, draftYear,
draftRound, matrixTotal, matrixPosition`. `spot` is the row of the chart, such
as `WR.X`; `zone` is `53`, `PS`, `reserve`, `IR` or `cut`, and empty means
`53`. The order of the lines is the depth order. `arrival` records how he got
there — `24/1` drafted 2024 round 1, `5` drafted in this year's fifth round,
`UDFA`, `FA` free agent, `TR` trade.

**UDFA** signings are `id, name, position, school, team`. An empty `team` means
signed with no club yet. An imported row records the same facts as a signing
made with the button.

**The draft's picks** are their own file, under Draft → More → Save Picks:
`id, name, position, school, overall, team`.

---

## The version that reads files

One build of the app takes everything from CSV files in a folder on the web and
writes nothing back. Nobody signs in. What you change stays in your browser: your
own draft, your own roster, your own tags.

### The folder

```
2026/
  boards/consensus.csv    one board per file; the file name is its author
  boards/dan.csv
  roster.csv              the official roster
  fa_candidates.csv       the official free agency
  rosters/dan.csv         Dan's own roster
  free_agency/dan.csv     Dan's own free agency
  picks.csv               picks and UDFA signings
  players.csv             extra facts: draft year, round, pick, team
```

A year folder is a season; the highest one is the current one. Leave out what you
don't have. Commas or semicolons both work.

Three optional files in the top folder hold settings: `settings.csv` (lines of
`key,value`: roundSizes, columnOrder, positionValue, matrixUrl; a
`settings.csv` inside a year folder can set that year's roundSizes),
`lineup.csv` (`name,spots`) and `compatible.csv` (`position,position`).

### Uploading

In the data repository on GitHub: open the folder, **Add file → Upload files**,
drop your file, **Commit changes**. A file with the same name replaces the old
one. It shows in the app a minute or two later, at most ten; reload the page.

Most files come straight out of the app: **Export Board CSV** (saved as
`rankings_<name>.csv`, which can stay as it is), **Export Roster CSV**,
**Export Candidates CSV**. **Save Picks** needs renaming to `picks.csv`. A board
export carries the remarks of whoever exported it, so export your own board.

### Who is who

A player is recognised by `id` where a row has one, else by name, school and
position. "Jr", capitals and punctuation don't matter; nicknames and typos do.
**Manage → Data problems** lists what the app could not sort out, with file and
line.

## Things worth knowing

**What you change lies over what is published.** Where you have not changed
something, you see it as it is published now, including later corrections.

**Boards freeze, evaluations don't.** A board freezes when its owner moves on to
the next season, where they get a fresh, empty one — a new draft class is
entirely new players, so carrying placements forward would assert judgements
about people nobody has watched yet. The rankings freeze; what you know about a
player keeps growing.

**Facts and opinions are different things.** Where a player was drafted, what
team has him and what he scored on the athletic matrix are facts — they live
on the player and are the same on everybody's board. Round, tier, order, tag
and remarks are opinions and belong to whoever holds them.

**If something looks wrong, export your session first.** A JSON export takes a
second and gives you a point to come back to.

---

## Where your work is kept

In the local version, everything lives in your **browser's storage** on the
machine you are using, and nothing is uploaded or synced. In the shared version
that is true of a viewer's changes and a viewer's own draft. It survives closing the tab, quitting the browser and
restarting the computer.

Two things will lose it, and they are worth knowing before a show:

**Clearing browsing data takes it with everything else**, and a private or
incognito window throws it away when you close the window. Don't build a board
in one.

**A browser can delete it on its own.** This is about work kept in the browser.
Signed in as an expert, your work, your own drafts and your settings are in the
database; only changes not sent yet, which tab is open and focus mode are in the
browser. Where your data is only in the browser, **Manage → Backup** lets you
allow permanent storage (Firefox asks you). Safari may delete it after 7 days of
use without a visit, whatever it answered.

An app **added to the home screen** is spared Safari's 7 days. On an iPhone or
iPad it keeps its own storage, apart from Safari's, so it opens empty: download
a backup first, add the app, then **Import backup** inside it.

So keep a copy: **Download backup** in that window. When there is work only this browser holds and no
download for a day, a line beside the Manage menu says so; **Not now** puts it
away for a week. The app cannot see whether the file was saved, so check that it
is there. Keep the one from the night before a draft.
