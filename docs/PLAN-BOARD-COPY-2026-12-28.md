# Copying and creating boards; viewers edit only their own

## What was asked

The user, 28 Dec 17:01, word for word:

> once you are FINALLY done with this, plan, review, implement the board copy mechanism as given to
> you by the cloud agent. With that viewers can no longer change experts boards directly.

**Relayed** by the other cloud session (its text, its quotes of the user; not seen by me first hand):

> USER'S DECISIONS (their words): "Derived goes. Viewers need to create/copy board before editing."
> / "\"Copy this board\" goes in the more menu. dont waste space." / "same mechanism for
> copying/creating boards via gui. create board modal: Board Name, Start From, Author (when signed
> in)" / "\"Who can see it\" stays. Experts who haven't signed in yet can be picked as Author. If
> filling fails halfway, delete the unfinished board and show the error." They also said there are
> no viewers yet (preview build), so existing viewer changes on boards need no conversion.
>
> PLAN
> - Scouting More menu: "New Board…" and "Copy this board…" (opens New Board with Start From filled
>   in). No header button, no banner, no blocked-drag hint.
> - New Board window: Board Name; Start From (Empty / CSV file / an existing board); Author
>   (signed-in experts only, default me); "Who can see it" stays. "blank for a derived board" goes.
> - Same steps as restore's admin path: create held by me, fill from Start From, then release
>   (holder none) if the author is another expert, who then claims it. Author me: keep it. A failed
>   fill deletes the unfinished board and shows the error.
> - Viewers: no Author field; their board stays in their browser. They edit only their own boards;
>   the layer of viewer changes on other boards is removed. Experts: unchanged (own board, consensus
>   as maintainer).
> - Tests include backup and restore of a copied board.
>
> TECHNICAL POINT TO SOLVE: an expert who has not signed in has only an email2author entry, no uid
> and no authors record. [...]
> NOT DECIDED (my suggestions only): a copy no wider in visibility than its source; a "copied from
> X, date" note; copy takes order, tiers and tags but not remarks. Also open: what an empty Author
> means for the existing shared-board case.

and, second relay:

> Verbatim: "so were fine! Experts who haven't signed in yet can't be picked as Author. update!"
> This replaces their earlier "can be picked": only experts who have signed in appear under Author
> [...] an unclaimed private board is visible to every expert, editable by nobody, and claimable by
> any expert: that behaviour is accepted as it is, no rules change. The rest of the plan is unchanged.

## Design

**New Board window** (Scouting → More → "New Board…", and "Copy this board…" which opens it with
Start From set to the board on screen):

- Board Name.
- Start From: Empty / CSV file / one of the boards of the season on screen that this person sees.
- Author, experts only: the experts who have signed in (author record, not deactivated, no
  placeholder `.local` address), default me. The free-text author goes, and with it the authorless
  board from this window: the shared board is made by its own menu item, as now.
- "Who can see it", experts only. For a copy it starts at the source's value.

**One mechanism** (`utils/boardRegistry` + `data/boardEntries`): create the board **private and held
by me**, so nobody sees it unfinished; fill it; then set the chosen visibility and, where the author
is another expert, holder none. Each step is confirmed with `landed`.

- From a board: its entries as stored (order, tier, tag, position reading), written with
  `putEntries`. Remarks are not copied: they belong to a person and a player, not to a board.
- From a CSV: the existing review step; the last step happens when it is submitted. **Cancelling the
  review deletes the board** (today it stays, empty).
- Empty: nothing to fill.
- A failed step: delete the entries written, then the board; show the error.

**Viewers** edit a board only if it was made in this browser (`madeHere`): `editRefusal` refuses a
placement on any other, so tier, order, tag, position reading and Add Players are read-only there,
with no new banner or hint. Their new board: `authorId` = `ownerId` = their identity, no author
record. `viewerLayer` loses its part-by-part merge of entries: where the published board has an
entry, it is what is shown.

**Changes viewers already have over published boards:** left stored, no longer shown (the published
entry wins), not deleted and not converted (relayed: there are no viewers yet).

**Old-app files** (the user's earlier order: imported in full): a visitor's changes to a published
board become their own copy of it, "<board> (mine)", made of the published entries with their
changes over them. Today they are laid over the published board, which would now hide them.

## Rules (deploy only on the user's word, with the rest)

`match /boards/{boardId}`, today `allow delete: if false`, becomes:

    allow delete: if isExpert() && resource.data.o == request.auth.uid && resource.data.v == 'private';

The board that fails is still private and held by its maker. Entries are removed first: a board
that is gone leaves its entries readable by everybody (`boardVisible`). Nothing else changes; an
author picked for somebody else is what restore does today.

## Lost, failed, refused, made up

Offline or refused: the step is not confirmed, the board is removed (queued behind the create).
If the removal does not get through either, a private board of mine remains, seen by me only.
The page closed between the steps: the same. A made-up file: nothing new.

## Tests, each red first

Unit: copy takes order, tiers, tags, positions and no remarks; unfinished board removed; a viewer
may not place on a published board and may on their own; published entries win over a stored change;
old-app import gives a copy. Rules: the holder deletes a private board; not a public or expert
one, not another's, not the shared one. Browser: New Board and Copy for a viewer and an expert;
another author gets a board nobody holds; backup and restore of a copied board. Existing browser
tests that drag on a shipped board copy it first.

## SPEC (not edited without permission; proposed)

§6 Boards: add "A viewer changes only boards made in their browser; to change another, they copy
it." §11: strike "What happens when an expert changes a board a viewer has already altered in his
own copy" (it can no longer happen).

## Commits

Rules; the window and the mechanism; viewers and the layer and the old import; user guide.
