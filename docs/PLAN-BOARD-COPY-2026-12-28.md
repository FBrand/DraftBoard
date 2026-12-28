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

**One write** (Reviewer, replaces the steps): the board and all its entries go out together
(`commitNow`), already with its final author, holder and visibility. There is no unfinished board,
so no release step and no cleanup; "if filling fails halfway, delete the unfinished board and show
the error" is met because it cannot stop halfway.

- From a board: the entries that say something (rank, tag, position reading), as stored. Over 499:
  refused with a sentence. Remarks are not copied, and stay as they are: a viewer writes their own on
  any player.
- From a CSV: the review first, the board on submit; cancelling leaves nothing. New players from the
  file are created before it, as in any import.
- Empty: the board alone.
- New Board and "Copy this board" only while the season on screen is the one I work in.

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

Under `/entries/{playerId}`: create, where the board does not exist yet and arrives in the same
write, has an author, is held by the writer or nobody, and is of the writer's season.
`allow delete: if false` for boards stays.

## Lost, failed, refused, made up

Offline or refused: nothing is written, and the window says why. A made-up file: nothing new.

## Tests, each red first

Unit: copy takes order, tiers, tags, positions and no remarks; one write; a viewer
may not place on a published board and may on their own; published entries win over a stored change;
old-app import gives a copy; a newer file's changes to published boards are not counted as taken but
said not to be shown; a board a visitor made in their own season stays editable. Rules: one write
for mine and for another; refused for held by another, shared, another season, an existing board. Browser: New Board and Copy for a viewer and an expert;
another author gets a board nobody holds; backup and restore of a copied board. Existing browser
tests that drag on a shipped board copy it first.

## SPEC (not edited without permission; proposed)

§6 Boards: add "A viewer changes only boards made in their browser; to change another, they copy
it." §11: strike "What happens when an expert changes a board a viewer has already altered in his
own copy" (it can no longer happen).

## Commits

Rules; the window and the mechanism; viewers and the layer and the old import; user guide.

## Reviewer's sign-off (28 Dec): signed with the one-write design and these, all taken in above

SPEC: the text is proposed, the user decides. This does not hold back the expert store's go.

## Added while building, for the Reviewer

- Remarks stay writable on a locked board for a visitor (the card had put them behind the pencil).
- A visitor's shared board in a season they start has an id and label of its own
  ("Consensus (mine)"): under the experts' id their ranking would be hidden once that year is
  published.
- A file with a visitor's changes over published boards says before the import that they are not
  shown.
