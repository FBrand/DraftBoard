# "Make official" is not offered where it cannot work

## What was asked

> "Make official" button: it shows for a season the show has left, then fails. Fix it? yes. plan
> review build merge when ready

## Cause

`RosterView` and `FreeAgencyView` offer it on `canEdit({ kind: 'stage' })`. `publishOfficial` asks
`canEdit({ kind: 'stage', shared: true })`, which also refuses a season older than the show's. So a
maintainer still working in such a season gets the button, then "Could not publish".

## Change

Both views offer it on the question the publishing asks:
`canPublish={canEdit({ kind: 'stage', shared: true }) && canPublish() && mayPublish(…)}`. It covers
what `!locked` did (an old season, access not checked, a file's data). Two lines. Nothing else: the
maintainer line and its "Maintain it" stay.

## Test

Shared build, red first: an expert maintains the official roster and free agency and has the button;
the show moves to the next year, the expert stays; after a reload neither screen has it. Then lint,
unit, the official specs, phone, push, GitHub run, merge into `firebase0.2`.
