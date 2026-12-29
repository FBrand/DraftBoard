# The help of the version without sign-in says only what is true there

## What was asked

The user:

> help docs are backend login possible aware?
> csv version does not mention experts, publishing, following, other peoples work, etc. ?

I showed which lines do, said which are wrong there, and proposed their own wording plus one
sentence in Basics saying where official and other people's versions come from. The user:

> all accepted.

## Change

- `utils/helpDoc`: one more block, `:::files`, for where nobody can sign in. No new question to
  the backend: the same `signIn`.
- `USER_GUIDE.md`:
  1. Basics, `files`: official versions and other people's come from the CSV files this version
     reads, with a link to that section.
  2. Scouting: "an expert's board" for `signin`; "one of the boards from the files" for `files`.
  3. Your work: the row "changes the database refused" and "doesn't send the changes to the
     database" are `shared`; `files` keeps "Your unsaved changes stay on the screen. Save to a file
     keeps a copy." The backup paragraph says "the data from the files" there; the season paragraph
     "a season the files have too".
  4. Words used here: "Published", "Maintainer", "Lead" and today's "Official" are `shared`;
     `files` has "Official: the version in the data files".

Kept: "Official", "Take official", "Fill gaps", "Follow the official draft" and "those other
people share": the controls and the choices exist there.

## Test

`helpDoc.test.js`, red first: to a reader where nobody can sign in, no tab says expert, database,
publish, maintainer, lead or sign-in, apart from the section that describes that version. Then
lint, unit, help specs, smoke, phone, push to `firebase0.2-upstream`.
