# One menu entry for backups, and a short window

## The user's words, 28 Dec

> experts need no text about local data backup.
> Backup for them is a way to save the db content they see locally. keep short.
>
> Non experts: All your data lives in this browser only. The browser might delete this data without
> warning. Allowing *** / Adding app desktop ** reduces the risk of the data being deleted, keeping
> a backup file ensures your data can be restored.
>
> rewrite, present again. readable

then, after the rewrite was shown: "what happens to ex/import full session?", "and the backup menu
entry?", "So Backup and Export Backup in one menu", and to "Do you want the import in the window
too?":

> ok. no changes to Discard my changes…

## Menu

"Backup…" (title: "Save or import a backup file") replaces "Export Full Session…" and
"Import Full Session…". "Discard my changes…" is untouched.

## Window "Backup", buttons "Import backup", "Download backup", "Close"

Expert:

> Save a copy of the database content you see as a file.
> The file includes the invited experts' e-mail addresses, but not other experts' private boards.
> Last download: {date}

Everyone else:

> All your data lives in this browser only. The browser might delete it without warning.
> Allowing permanent storage, or adding the app to your home screen or desktop, reduces that risk.
> A backup file lets you restore your data.
> [Allow permanent storage]
> Last download: {date}

- Granted: "Permanent storage is allowed." in place of the button. Refused: the button stays, with
  "The browser said no." Unsupported: neither.
- iPhone and iPad only: "The home screen app starts empty. Download a backup first and import it
  there."
- Never downloaded: "No backup downloaded yet."
- A storage that cannot be read: the alert and the disabled download, as now.

## What follows from the names

"Full session exported." becomes "Backup downloaded."; "Import full session?" becomes
"Import backup?"; the user guide says the new names. Error texts about a "session file" stay.

## Tests

Unit: none (no logic). Browser, red first: menu has "Backup…" and neither old entry; the window's
text for expert and visitor; import through the window. The specs using the old entries go through
the window.
