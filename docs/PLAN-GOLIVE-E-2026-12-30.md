# E: unsent work is in the file, gets sent, and is called unsaved (findings 5, 9, 10)

**Plan only.** Built after the Reviewer has signed and the user has said so.

## 5. "Save to a file" lacks the unsent changes

**Cause.** The file takes `repository.published()`: refused writes are not in it, and a waiting write
is only where its collection has been read, which after a reload without connection it has not.
**Change.** `backupFile()` adds one list, `unsent`: this person's queued writes (waiting, on the way,
refused) as `{collection, id, doc, op, refused}`, from a new `repository.unsent()`. Both exports get
it. Somebody else's writes kept in this browser are not in it.
**What an import does with them (signed condition 3).** An expert's restore (`restorePlan`) lays
the `unsent` of one's **own** file (`owner.id` is me) over its `data` before it compares: a few
lines, checked like the rest of the file, a patch laid over the document it patches. They show in
the usual lines ("Your remarks: 1 different"), with the usual ticks (missing ticked, different not),
and the rules decide as always. What only an admin may write is offered to an admin only. A
visitor's import ignores the list. The two texts that say importing does not send them change:
- bar (where it shows): "Importing the file offers them again." Untrue for an expert's own player
  corrections while restore offers players to admins only (E3, the user's yes or no is open).
- Discard dialog: "…importing that file offers those you are allowed to write."
Files also: `restore.js`, `SyncStatus.jsx`.
**Green:** golive `header` G6b.

## 9. After a reload without connection the access check is never repeated

**Cause.** `auth.js` marks the sign-in `unconfirmed` and waits for the Retry button. No write is sent
while unconfirmed, so the bar says "retrying" and nothing happens.
**Change.** While unconfirmed, `recheckAccess()` runs on the browser's `online` event and every 30 s;
both stop once it has answered. The queue already retries every 2 s and sends by itself.
An automatic check that finds the invite gone says so where the Retry button's answer stands today
(else the reason vanishes with the demotion).
**Cost.** One read, only when the database answers.
**Green:** golive `draft` "the waiting pick is sent … without a click"; G5 stays green.

## 10. Browser offline: "Saving…" without end

**Cause.** A write offline neither succeeds nor fails, so it stays "on the way" for good.
**Change.** A write on the way for 55 s (within the 60 s accepted) turns the bar into the user's own
words, with "Save to a file":
> DB connection lost, 2 unsaved changes

(one: "1 unsaved change"). The user, 31 Dec: no brackets, and the second part only when there are
changes. So without changes the bar says "DB connection lost" alone, with no buttons; that is known
only where the browser reports being offline (`online`/`offline` events). "Save to a file" only with
changes. No "Try again" for a write already sent: it would do nothing. It goes back by itself when
the write lands. The "retrying" state says the same and keeps its "Try again". A used-up daily
allowance is no lost connection: there the bar says the advice it has for that ("The database's daily
allowance is used up…").
**Signed with these (Reviewer, 31 Dec):**
1. Offline with changes: "DB connection lost, 2 unsaved changes" **at once**, without the 55 s, or the
   bar would go to "Saving…" and back. The timer is only for a connection the browser believes is up.
2. The CSV build has no database: the bar never says this there. Tested.
3. Refused changes and "Changes are not being kept" go first, offline too: neither gets better when
   the connection returns.

`repository.js` (**one** timer, for the oldest still on the way; when it fires it announces and is set
for the next: an import sends hundreds at once), `SyncStatus.jsx`. With item 5 the file holds these writes.
**Green:** golive `header` G6.

**Help (signed condition 2).** `USER_GUIDE.md`, "If saving fails", one row changes and no other:
the row "unsaved — retrying" becomes "**DB connection lost** | Nothing. The changes are sent when it
returns. **Save to a file** keeps a copy".

**Could break.** A slow but working write over 55 s says the connection is lost until it lands. Rules and SPEC
unchanged.

## Tests, red first

Lasting (push run): unit, `unsent` holds a refused and a waiting write and the file carries it; unit
with a fake clock, the state after 55 s and back; shared, offline pick, reload, connection back, the
pick is in the database without a click.

Also green, and staying so: golive `header` G4 with a waiting change (sign-out keeps asking).
The waiting state reports its writes as `pending`, so sign-out asks for them too; today it does not
ask for writes that are only on the way.
Also within the first 55 s (Reviewer): `unsaved()` in `SessionUser.jsx` counts the writes on the way
too, so `syncState` reports their number while saving. With a connection that lasts a fraction of a
second.

## Added 31 Dec: the user's "E1 needs fixing" (signed)

**E1. After access is confirmed the draft stays locked until Reload.** When access is confirmed, by the
automatic check or by the Retry button, **and something could not be loaded** (`hasUnread()`), the
page reloads. Where only the invite check failed and the data is there, announcing is enough: no
reload of a working page. At most **one** automatic reload per tab (`sessionStorage`); after that the
Reload button stays as today. Waiting changes are kept and sent after it. Lost with the reload: text
typed and not yet saved, and an open window. `auth.js`, `App.jsx`. The test of item 9 also asserts
that the draft can be changed afterwards.
