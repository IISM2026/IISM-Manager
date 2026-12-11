# IISM Academic Manager (Supabase)

Vanilla HTML, CSS and JavaScript app for GitHub Pages. Data lives in Supabase (Postgres) with Google sign-in for the admin and a passcode for teachers.

## Files

| File | Purpose |
| --- | --- |
| `supabase-config.js` | Your Project URL, publishable key and admin Gmail (edit this) |
| `schema.sql` | Tables, access rules and teacher functions (run once in Supabase) |
| `data-layer.js` | Reads, writes, caching and sign-in |
| `app.js`, `features.js` | Interface, timetable, attendance, calendar, activity log |
| `rules-engine.js`, `importer.js`, `sample-data.js` | Curriculum rules, CSV/Excel import, sample data |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installable app and offline cache |
| `.github/workflows/keep-alive.yml` | Stops the Free project pausing |

## Setup

Follow `SETUP-GUIDE.md`. In short: create a project, run `schema.sql`, enable Google sign-in, fill `supabase-config.js`, upload to GitHub Pages.

## Access

- Visitors: view students, teachers, timetables, calendar, exams.
- Teachers: sign in with teacher code and TeacherID. They manage their own subjects, timetable, attendance and enrolments. TeacherIDs and birth dates are not publicly readable.
- Admin: Google sign-in with the email in `schema.sql` and `supabase-config.js`. Full editing, import, backup and activity log.

## Notes

- Live updates cover students, assignments, timetable, exams and settings. Press Refresh for the rest.
- The Free plan has no backups. Use Backup on the Dashboard monthly.
- Keep `supabase-config.js` values to the publishable key only. Never use the secret key.
