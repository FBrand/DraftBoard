# New in-app help: relayed plan and text (not yet ordered)

WHY: the old guide is one 5,600-word scroll that mixes viewers, experts and file maintainers. The user dislikes its writing style.

=== PLAN ===

Agreed with the user
1. Help is a tabbed view, one tab per phase.
2. A help button in each phase screen opens that phase's tab. The global Help button opens the first tab, now named "Basics" (the user wanted a better name than "Start here"; "Basics" is my proposal).
3. Sections are extended or replaced depending on whether the user is signed in as an expert: a one-line hint on top, details at the bottom ("For experts"). The expert hint is based on the user's own wording.

My proposals, mentioned to the user but not explicitly confirmed
4. Tabs as a vertical list on the left on desktop, a dropdown on phones, so they don't look like the app's own tabs.
5. The phase help button is a small "?" beside the phase title, so it stays visible when the toolbar scrolls.
6. Replace text in place where the expert's answer differs; add at the bottom where it is only extra.
7. Links between sections switch tabs and scroll to the heading. Each tab has an address such as ?help=scouting and starts at the top.
8. Signed-out visitors don't see expert text. "Show expert help" (link target #expert-help, not a section) reveals it.
9. The Admin tab is shown to admins only.
10. One Markdown source file. Optional later: a search box, because Ctrl+F only finds text in the open tab.
Also worth doing, from my review: give the window role="dialog", and move focus into it on open and back on close.

Format of the source
- "# " starts a tab. {#id} on any heading is its link target.
- ":::viewer", ":::expert", ":::admin" up to a line ":::" is shown only to that reader. Admins also see expert blocks.
- Blockquotes are warnings; style them as highlighted boxes.

PLEASE CHECK AGAINST THE CODE. I inferred these or couldn't test them:
a. Your renames. I read in your recent messages that "live draft" became "official draft", that menu entries lost their "…", and that "Discard my changes" was removed, and I used "Run private Draft", "Run official Draft", "Export Picks" and "Release Board Ownership". "Follow the official draft", "Load Picks" and which old entry each new name replaces are my guesses.
b. "Start yours again from here" and "Release lead" are still open with the user. Update the text once they decide.
c. "Until you change something, you see the official version" (Free Agency) matches the current behavior; the user hasn't yet decided on follow versus stored copy.
d. Name colors: blue = FA, bright yellow = drafted this year, dark gold = UDFA, white = everyone else. Inferred from the cards.
e. White border = best available at the position (class "best"). On the live page it also marks UDFAs already signed by other teams. Intended?
f. "Take official", "Fill gaps from official" and "Paste Depth Chart Source" are described from their names only.
g. "Others can read your notes, even if your board is private": the old guide only implies it.
h. What a click does on the Draft Board during a running draft. I only saw it after the draft, when a drafted player opens his card and an available one opens the signing form.
i. All expert and admin steps come from the old guide.

STILL MISSING
- Who sees an expert's UDFA signings? The UDFA tab has no "For experts" section until that is known.
- What the athletic matrix is. The old guide never explains it.
- Left out on purpose: importing files from the old app and older session files. Add a short Reference section if people still need it.

Style, if you edit: say what to do, then what happens. One idea per sentence. Give a reason only if it prevents a mistake. No slogans, no defending the design, no app history. One name per thing.

=== FILE: draftboard-help.md (everything below this line) ===

<!--
FORMAT
Each "# " heading is one help tab. The id in {#...} is for links and ?help=...
Text between ":::viewer", ":::expert" or ":::admin" and the closing ":::" is shown only to that reader.
Admins also see expert blocks. The whole Admin tab is for admins.
-->

# Basics {#basics}

DraftBoard follows one NFL offseason, from free agency to the final 53-man roster. Use it to follow a live show, or to build your own version.

## The five phases

| Tab | Use it to |
|---|---|
| 💰 Free Agency | See where the team is thin and list players to sign |
| 🔎 Scouting | Rank and tag the draft class |
| 📋 Draft Board | Follow the draft or make your own picks |
| 🪧 UDFA | Sign players who weren't drafted |
| 🏈 Roster | Build the 53-man roster and practice squad |

You can switch tabs at any time. For help with a phase, press **?** beside its title.

## Read a player card

| On the card | Meaning |
|---|---|
| **#103** | Rank on the selected board |
| **PK 76 PIT** | Drafted 76th, by Pittsburgh |
| **UDFA DAL** | Undrafted, signed by Dallas |
| Faded card | Already drafted |
| White border | Best available at the position |
| Gold border | On your team |
| ★ ❗ 🔎 ✚ | Tagged Like, Avoid, Monitor or Injury |

Click a player in Scouting, or a drafted player on the Draft Board, to open his full card.

## Viewers and experts

**Viewers** can use every phase without signing in. Their changes stay in their own browser.

**Experts** are invited. They sign in, and their work can be shown to others. Experts can set the name others see in **Manage → Your Name**.

:::viewer
Are you an expert? Sign in to publish your work. [Show expert help](#expert-help)
:::


# 💰 Free Agency {#fa}

:::viewer
Your work is saved only in this browser, and nobody else can see it. [Keep a backup](#work)
:::
:::expert
Your work is saved in the database, and you can publish it. [For experts ↓](#fa-experts)
:::

Find the positions that need help and list the players you might sign.

## What you see

- **Rows** are positions on the depth chart. The number is how many spots the position has.
- **Projected 53** holds the players you expect to keep.
- **Reserve** holds other candidates.
- **Cut Panel** holds players you have let go.
- **Needs**, at the top, lists the positions that are short on your roster.

Name colors show how a player arrived:

| Color | Meaning |
|---|---|
| Blue | Free agent |
| Bright yellow | Drafted this year |
| Dark gold | Undrafted |
| White | Everyone else |

The small label gives the details: **24/1** is drafted in 2024, round 1. **R5: 176** is this year's round 5, pick 176. **FA** is free agent, **UDFA** is undrafted and **TR** is trade.

## What you can do

- **Add a player:** press **+ Add Candidate**, or **+** in a row. See [Who is this?](#who)
- **Move a player:** drag him to another spot or row.
- **Reorder positions:** drag a row.
- **Change the number of spots:** press **−** or **+** under the position.
- **Remove a position:** press **✕**. Its players move to the Cut Panel.
- **Take back a change:** press **Undo**.

Until you change something, you see the official version. Your first change creates your own copy.

Free Agency never changes your roster. To bring your choices over, use [Sync](#roster-sync) on the Roster tab.

### Position and Roster Position

When you add a player, you can fill in two fields:

- **Position** is what he plays, such as OT.
- **Roster Position** is the row he stands in, such as LT.

One is enough. If you give only a position, the app picks a matching row. If no row matches, he goes to the Cut Panel.

### Look at another version

The buttons at the top switch between your version, the official one and those other people share. You can edit only your own.

## More menu

- **Import Candidates CSV** replaces the players on your chart. Set up the rows and spots first: players without a matching spot go to the Cut Panel.
- **Export** and **Download CSV Template** are here too. See [CSV files](#csv).
- **Reset** returns this phase to the official version.

:::expert
## For experts {#fa-experts}

- **Choose who sees your version:** Experts only (the default), Just you, or Everyone.
- **Publish the official version:** choose **Maintain it**, then **Make official**. Only one expert can be the maintainer at a time. Choose **Release** to hand it over.
:::


# 🔎 Scouting {#scouting}

:::viewer
Your work is saved only in this browser, and nobody else can see it. [Keep a backup](#work)
:::
:::expert
Your work is saved in the database, and you can publish it. [For experts ↓](#scouting-experts)
:::

Rank the draft class and record what you think of each player.

## What you see

From left to right:

1. **The board:** every ranked player, in order
2. **The groups:** the same players by position, school or round
3. **Unmatched:** players missing the information used for grouping
4. **The player card,** once you select someone

On a phone, you see only the groups.

Players are ranked in rounds, and in tiers within each round. **2.1** is round 2, tier 1. **???** means the player isn't ranked on this board. Unranked players don't appear on the Draft Board or UDFA tab.

## What you can do

- **Switch boards:** choose a name under **Board**. Each board is one ranking of the class.
- **Regroup or filter:** use **Group by** and the filter buttons. This doesn't change the ranking.

### Start your own board

:::viewer
You can change only boards you made. To work from an expert's board, copy it first.
:::

1. Choose **More → New Board** or **More → Copy this board**
2. Name the board.
3. For a new board, choose a starting point: empty, a CSV file or an existing board.

A copy includes the ranking and tags, but not the notes. You can create boards only in the current season.

### Rank a player

Use any of these:

- **Drag** him by the **⠿** handle.
- **Type a total rank** on his card. The players in between move by one.
- **Set his round and tier** on his card.

### Tag a player

Click him and choose **★ Like**, **❗ Avoid**, **🔎 Monitor** or **✚ Injury**.

### Write notes

Add strengths, weaknesses and notes on his card. You can do this for any player, on any board. Your notes stay with the player from season to season.

:::expert
> **Others can read your notes, even if your board is private.** Don't write anything you aren't ready to share.
:::

In the other tabs, press **✎** on the card before writing.

### Add a missing player

1. Press **+ Add Players**.
2. Type the players in, or import a CSV file.
3. Check each match, then submit. Nothing is saved before that.

New players start unranked. See [Who is this?](#who)

### Delete a player

You can delete a player only if nobody has ranked, tagged or written about him. Otherwise his card shows which boards include him and lets you clear your own opinions.

## More menu

- **Rename Board** changes the board's name. Existing links still work.
- **Export Board CSV** saves the board as a spreadsheet file.
- **Delete this board** removes the board with its ranking and tags.

:::expert
## For experts {#scouting-experts}

- **Choose who sees a board** when you create it.
- **Create a board for another expert** by choosing them as the author. They then use **Claim This Board**.
- **Give up a board** with **Release Board Ownership**.
- **Edit the shared board:** only its maintainer can. Choose **Maintain it** if nobody has the role.
:::


# 📋 Draft Board {#draft}

:::viewer
Your work is saved only in this browser, and nobody else can see it. [Keep a backup](#work)
:::
:::expert
Your work is saved in the database, and you can publish it. [For experts ↓](#draft-experts)
:::

Follow the draft as it happens, or make the picks yourself.

## What you see

- **Columns** are positions. **Rows** are the rounds players are ranked in, not the rounds they were picked in.
- **Remaining,** on the left, lists the players still available.
- **Picks,** on the right, lists every pick so far.
- **Your picks** run along the bottom.

A white border marks the best available player at each position. A player still high on the board after his round has passed has fallen further than expected.

Rounds with nobody left are hidden. **⛶ Full Board** shows every round.

On a phone, **📊** opens Remaining and **🕒** opens Picks. Use **−** and **+** to fit more positions on the screen.

## What you can do

### Follow the official draft

This is the default. New picks appear as they are made.

### Make your own picks

1. Choose **More → Run private Draft**. You start from the current official pick.
2. Click a player to draft him.
3. Press **Undo** to take back the latest pick. Press it again to go back further.

Nobody else sees your draft. **More → Follow the official draft** takes you back, and your draft is kept.

To restart your draft from the current official pick, choose **More → Start yours again from here** while following.

### Correct a pick

Press **⇄** beside a pick to change the player. The pick number stays the same.

### Draft someone who isn't on the board

Press **+ Draft Unranked Player**. See [Who is this?](#who)

### Move players during the draft

Turn on **✎ Edit Board**, then drag a card:

- **To an empty space** to change his round and tier
- **Onto another player** to rank him directly above that player
- **To another column** to change his position on this board only

Turn it off when you're done, so you don't move anyone by accident.

## More menu

- **Export Picks** and **Load Picks** store this draft's picks in a CSV file and read them back.
- **Reset Draft** clears every pick. UDFA signings stay.

:::expert
## For experts {#draft-experts}

- **Lead the official draft:** choose **More → Run official Draft**. Viewers then see your picks as you make them.
- **Hand over:** release the lead in the same menu. If the lead is away, an admin can release it.
- **Run private Draft:** only you see this draft. It's available on all your devices.
:::


# 🪧 UDFA {#udfa}

:::viewer
Your work is saved only in this browser, and nobody else can see it. [Keep a backup](#work)
:::
:::expert
Your work is saved in the database, and you can publish it.
:::

Sign the players who weren't drafted. This phase starts after the last pick.

## What you see

- **The board** shows who is still available, in the same layout as the Draft Board.
- **Signed,** on the right, lists your team's signings.
- **The counter** at the top counts your team's signings, not the whole league's.

## What you can do

### Sign a player

1. Click him. A form opens with his details filled in.
2. Check the team.
3. Choose one:
   - **Sign UDFA** signs him to that team.
   - **Sign · No Team** marks him as signed when the team isn't known yet.
   - **Minicamp Invite** records an invitation, not a signing.

### Sign someone who isn't on the board

Press **+ Sign Unranked Player**. See [Who is this?](#who)

## More menu

- **Export / Import Signed UDFAs** saves your signings to a CSV file or reads them back.
- **Reset UDFA Signings** clears the signings. Draft picks stay.


# 🏈 Roster {#roster}

:::viewer
Your work is saved only in this browser, and nobody else can see it. [Keep a backup](#work)
:::
:::expert
Your work is saved in the database, and you can publish it. [For experts ↓](#roster-experts)
:::

Build the final 53-man roster and the practice squad.

## What you see

Roster works like [Free Agency](#fa), with the same rows, colors and labels. The columns are different:

- **53-Man:** the active roster
- **Practice Squad**
- **Reserve:** injured players
- **Cut Panel:** players you have let go

The counters at the top show how many places are filled.

## What you can do

You add, move and remove players as in [Free Agency](#fa). The button here is **+ Sign Player**.

### Fill the roster from the other phases {#roster-sync}

Choose **More → Sync from FA/Draft/UDFA**. It adds your free agents, draft picks and UDFA signings.

Sync fills only empty spots. It never replaces or removes anyone, so you can run it as often as you like.

If a player's own row is full, he goes to a similar position with room, and a message tells you. A kicker, punter or long snapper goes to the Cut Panel instead.

### Look at another version

The buttons at the top switch between your roster, the official one and those other people share. You can edit only your own.

Once you have your own roster, two more buttons appear:

- **Take official** replaces your roster with the official one.
- **Fill gaps from official** fills only your empty spots.

## More menu

- **Import Roster CSV** replaces the players on your roster. Set up the rows and spots first.
- **Paste Depth Chart Source** reads a depth chart you paste in.
- **Export Roster CSV** and **Download CSV Template** are here too. See [CSV files](#csv).
- **Reset** empties your roster.

:::expert
## For experts {#roster-experts}

- **Choose who sees your roster:** Experts only (the default), Just you, or Everyone. This is separate from Free Agency.
- **Publish the official roster:** choose **Maintain it**, then **Make official**. Only one expert can be the maintainer at a time. Choose **Release** to hand it over.
:::


# Your work {#work}

Changes are saved as you make them. Everything on this page is in the **Manage** menu.

## Where it's saved

:::viewer
Your work is only in this browser, on this device. You can lose it if:

- you clear your browsing data
- you use a private window and close it
- the browser deletes it. Safari may do this after 7 days of use without a visit to DraftBoard

**Download a backup regularly,** above all before a draft. In **Manage → Backup** you can also ask the browser to keep the data permanently. Safari may delete it anyway.

### Home screen app on iPhone and iPad

Safari's 7-day limit doesn't apply to the app on your home screen. The app starts empty, so move your work first:

1. Download a backup in Safari.
2. Add DraftBoard to the home screen.
3. Open it there and choose **Import backup**.
:::
:::expert
Your boards, rosters, drafts and settings are in the database, and you can use them on any device. Changes that haven't been sent yet are only in this browser.
:::

## Back up and restore

- **Manage → Backup → Download backup** saves everything you can see, including your own changes. Check that the file arrived.
- **Manage → Backup → Import backup** reads the file again.

The CSV exports in each phase cover only that phase. They don't replace a backup.

:::viewer
When you import a backup, your changes come back. The published data stays current. If it can't be loaded, you see the backup's copy until you choose **Back to live**.
:::
:::expert
> **Your backup contains the email addresses of invited experts.** Be careful who you give it to. It doesn't contain other experts' private boards.

When you import a backup, the app lists every difference from the database. Tick what you want to restore:

- **Missing items** are already ticked.
- **Changed items** aren't ticked, because the database version is probably newer.

You can restore only your own work, and only in the current season. Restoring never deletes anything.
:::

## Undo or reset

| To | Use |
|---|---|
| Take back the last change | **Undo** |
| Clear one phase | **More** menu in that phase |
| Clear several phases | **Manage → Reset Season** |

Resets affect only your own work. The app offers a backup before a reset.

## If saving fails

A message appears beside the Manage menu:

| Message | What to do |
|---|---|
| **Saving** | Nothing |
| **Unsaved, retrying** | Wait. The app keeps trying |
| **Could not save** | Press **Try again** or **Save to a file** |
| **Changes are not being kept** | Press **Save to a file** now. The browser refuses to store your work |

Your unsaved changes stay on the screen. **Save to a file** keeps a copy, but doesn't send the changes to the database.

## Seasons {#seasons}

You can edit only the current season. Older seasons are read-only, but you can still add notes to their players.

Open **Manage → Seasons** to:

- **Look at an older season**
- **Start the next season.** Last season's roster becomes your list of free agency candidates. Your new roster keeps its positions but has no players, and your board starts empty.
- **Go back to the previous season**

> **Going back deletes your roster and free agency for the season you leave.** Download a backup first.

:::viewer
A season you start is only in your browser. If the experts start the same season later, you see their published work with your changes on top. If you go back from a season only you have, the whole season is deleted. In a published season, your own draft is deleted too, but your boards stay.
:::
:::expert
Each expert moves to the next season separately. If last season had an official roster, the first expert to move also creates the new official versions.

Players and rankings stay when you go back. When the last expert leaves a season, its official versions and draft picks are deleted too, and the season is hidden.
:::


# Admin {#admin}

<!-- Show this whole tab only to admins. -->

You can do everything experts can, and also manage people and the show.

## Manage experts

Open **Manage → Manage Experts** to invite or remove experts, and to make someone an admin. You can't remove yourself, so there is always at least one admin.

> **When you remove an expert, the other experts can see that person's private boards and rosters.**

## Release a role

If someone is away, you can release their role as draft lead or maintainer so that another expert can take over.

## Choose the show's season

Open **Manage → Seasons** and choose **Make it the show's**. The official draft runs in this season, and it's the one the audience sees. Only an admin can go back in a way that removes it.

## Restore published data

When you import a backup, you can also restore seasons, players, settings, the shared board, the official versions, and other experts' missing boards. Restored boards have no owner until someone claims them.

If a season is missing from the database, restore it before anyone's work in it.

## Set the default team

The team you set applies to everyone who hasn't chosen their own.


# Reference {#reference}

## Who is this? {#who}

When you add, sign or import a player, the app checks whether it already knows him. It lists possible matches, best first.

- **Perfect match:** already selected. Name, position, school and draft year are the same.
- **Possible match:** choose the right player, or **New player**.
- **No match:** the app adds him as a new player.

If you select a player and then change his name, position or school, he becomes a new player.

When you import a file, **Leave this line out** skips a player. Nothing is saved until you confirm.

## Settings

**Team** is the team whose offseason you're working on.

**Scouting → Settings** applies to all boards:

- **Positional value order** and **athletic matrix weights**
- **Who can fill whose slot:** positions that can stand in for each other, such as OT and IOL
- **Where each name lines up:** which roster rows a position name fits

## CSV files {#csv}

You can edit these files in any spreadsheet program. Every file starts with `id, name, position, school`. Leave `id` empty for players you type in yourself. The app uses it to recognize players it exported.

| File | More columns |
|---|---|
| Board | `tag, round, tier, rank, matrixTotal, matrixPosition, evaluation` |
| Roster, Free Agency | `spot, zone, arrival, previousTeam, draftYear, draftRound, matrixTotal, matrixPosition` |
| UDFA signings | `team` |
| Draft picks | `overall, team` |

### Board files

Only the name is required. Importing adds to the board and doesn't remove anyone.

Write strengths, weaknesses and notes in `evaluation`, one per line:

```
Remarks:
+ Elite arm talent
- Footwork under pressure
• Two-year starter
```

Keep `Remarks:` as the first line. Without it, spreadsheet programs may read the text as a formula.

### Roster and Free Agency files

- `spot` is the row, such as `WR.X`.
- `zone` is `53`, `PS`, `reserve`, `IR` or `cut`. Empty means `53`.
- `arrival` is `24/1` (2024, round 1), `5` (this year's round 5), `UDFA`, `FA` or `TR` (trade).
- The order of the lines is the order on the depth chart.

### UDFA files

An empty `team` means the player has signed, but the team isn't known yet.

## The version without sign-in {#files}

One version of DraftBoard reads its data from CSV files. Nobody signs in, and everyone's changes stay in their own browser.

### Folder

Each season has its own folder, and the highest year is the current season. Leave out any file you don't have.

```
2026/
  boards/consensus.csv    one file per board
  boards/dan.csv
  roster.csv              official roster
  fa_candidates.csv       official free agency
  rosters/dan.csv         Dan's roster
  free_agency/dan.csv     Dan's free agency
  picks.csv               picks and UDFA signings
  players.csv             draft year, round, pick, team
```

Three optional files in the top folder hold settings:

| File | Contents |
|---|---|
| `settings.csv` | `key,value` lines: `roundSizes`, `columnOrder`, `positionValue`, `matrixUrl` |
| `lineup.csv` | `name,spots` |
| `compatible.csv` | `position,position` |

A `settings.csv` inside a season folder can set that season's `roundSizes`.

### Update a file

1. Export it from the app. Rename the file from **Export Picks** to `picks.csv`. Board files can keep their exported name.
2. Open the folder in the data repository on GitHub.
3. Choose **Add file → Upload files**, add your file and choose **Commit changes**. A file with the same name is replaced.
4. Wait up to ten minutes, then reload DraftBoard.

A board export contains the notes of the person who exports it, so export your own board.

If a player isn't recognized, check the spelling. Nicknames and typos cause mismatches. **Manage → Data problems** lists the file and line.

## Words used here

| Word | Meaning |
|---|---|
| **Board** | One ranking of the draft class |
| **Tier** | A group of similarly rated players within a round |
| **Published** | Visible to other people |
| **Official** | The published version that everyone sees by default |
| **Maintainer** | The expert who can change an official version or the shared board |
| **Lead** | The expert whose picks the official draft shows |
| **UDFA** | Undrafted free agent |

