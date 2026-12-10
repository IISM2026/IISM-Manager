# IISM Academic Manager

A static web application for managing students, teachers, subject enrolments, weekly timetables, exam schedules, attendance sheets, and the academic calendar for International Islamic School Malaysia (Secondary, Grades 7 to 11).

It runs on plain HTML, CSS, and modular JavaScript with no build step, hosted on GitHub Pages and backed by Supabase (Postgres, Auth, and Realtime).

---

## 1. Demo Mode (Before Connecting Supabase)

When `supabase-config.js` still contains the placeholder `SUPABASE_URL` or `SUPABASE_PUBLISHABLE_KEY`, the app starts in **demo mode**:

- All sample data from `sample-data.js` loads in browser memory.
- Pressing **Admin** signs you in as a local demo admin.
- **Teacher sign in** works with any `TeacherCode` and its matching `TeacherID` from the sample staff list.
- Changes work for testing and printing, and reset when you reload the page.

---

## 2. Create the Supabase Project

1. Sign in to Supabase and create a new project.
2. Open **Project Settings -> API** and note:
   - **Project URL** (`https://xxxxx.supabase.co`)
   - **Publishable (anon) key**

---

## 3. Run `schema.sql`

1. Open the **SQL Editor** in your Supabase dashboard.
2. Open `schema.sql` from this repository.
3. At the bottom of `schema.sql`, replace `your-admin-email@gmail.com` with your real admin Gmail address.
4. Paste the entire `schema.sql` script into the SQL Editor and run it once.

---

## 4. Turn On Realtime for the Listed Tables

`schema.sql` adds the daily working tables to the `supabase_realtime` publication. In the Supabase dashboard under **Database -> Publications -> supabase_realtime** (or **Database -> Tables**), verify Realtime is enabled for:

- `students`
- `teaching_assignments`
- `timetable`
- `exam_timetable`

Other tables (`staff`, `classes`, `subjects`, `venues`, `calendar_events`, `settings`) are loaded on demand with the Refresh button to keep Realtime message usage low.

---

## 5. Set Up Google Sign-In for Admin

### A. Google Cloud OAuth Client
1. Open Google Cloud Console and select or create a project.
2. Go to **APIs & Services -> OAuth consent screen**, configure your app details, and publish or add your admin Gmail as a test user.
3. Go to **APIs & Services -> Credentials -> Create Credentials -> OAuth client ID**.
4. Choose **Web application**.
5. Under **Authorized redirect URIs**, add your Supabase callback URL:
   `https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback`
6. Copy the **Client ID** and **Client Secret**.

### B. Supabase Auth Provider and Redirect URLs
1. In Supabase, go to **Authentication -> Providers -> Google**, enable it, and paste the **Client ID** and **Client Secret**.
2. Go to **Authentication -> URL Configuration**:
   - **Site URL**: `https://YOUR-USERNAME.github.io/YOUR-REPO-NAME/`
   - **Redirect URLs**: add both:
     - `https://YOUR-USERNAME.github.io/YOUR-REPO-NAME/`
     - `https://YOUR-USERNAME.github.io/YOUR-REPO-NAME/index.html`
     - `http://localhost:*` (optional, for local testing)

---

## 6. Fill `supabase-config.js`

Open `supabase-config.js` and fill in only these three values:

- `SUPABASE_URL`: your Supabase Project URL
- `SUPABASE_PUBLISHABLE_KEY`: your Supabase publishable (anon) key
- `ADMIN_EMAIL`: your admin Gmail address (must also exist in the `admins` table)

Never overwrite `supabase-config.js` with placeholders once you have filled it in.

---

## 7. Deploy to GitHub Pages

1. Push this folder to a GitHub repository.
2. Open **Settings -> Pages** in the repository.
3. Set **Source** to **Deploy from a branch** (`main`, `/ (root)`).
4. In **Settings -> Secrets and variables -> Actions**, add two repository secrets so the twice-weekly keep-alive workflow can run:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`

---

## 8. Load Data

1. Open the deployed site, press **Admin**, and sign in with your Google account.
2. Open the **Dashboard** tab.
3. Either click **Seed Sample Data** to load the pre-built school data, or click **Import CSV / Excel (.xlsx)** to upload an updated `IISM Data Management.xlsx` workbook.

---

## 9. Database Schema Overview

- `staff`: `teacher_code` (PK), `name`, `teacher_id` (private), `role`
- `classes`: `class_id` (PK), `class_name`, `grade`, `section`, `stream`, `homeroom_teacher_code`, `capacity`
- `subjects`: `subject_id` (PK), `name`, `groups`, `exam_papers`, `offered_grades`, `offered_classes`, `whole_grade`
- `students`: `student_id` (PK), `name`, `gender`, `class`, `grade`, `stream`, `intensive_english`, `birth_date` (private), `enrolled_subjects`, `subject_override_notes`, `sport_house`, `club`, `nationality`, `props`
- `teaching_assignments`: `assignment_id` (PK), `teacher_code`, `subject_id`, `grade`, `class`, `group_code`, `venue`, `notes`, `removed`
- `venues`: `venue_id` (PK), `name`, `seating_capacity`
- `exam_timetable`: `exam_id` (PK), `subject_id`, `paper_name`, `grade`, `exam_date`, `start_time`, `end_time`, `venue_id`, `invigilator_teacher_codes`, `assigned_student_ids`
- `timetable`: `slot_id` (PK), `teacher_code`, `day`, `period`, `entries`
- `settings`: `key` (PK), `value`
- `calendar_events`: `event_id` (PK), `title`, `start_date`, `end_date`, `all_day`, `start_time`, `end_time`, `type`, `color`, `notes`, `holiday`
- `activity_log`: `id`, `who`, `role`, `kind`, `text`, `created_at`
- `admins`: `email` (PK)

---

## 10. Security Model

- Row Level Security (RLS) is enabled on every table.
- The Supabase publishable (anon) key is public in browser code; protection is enforced by Postgres RLS, column-level `SELECT` grants, and `security definer` functions.
- Public visitors can read only public columns (`birth_date` on `students` and `teacher_id` on `staff` are withheld from `anon` and omitted from `public_students` and `public_staff`). Student and teacher names are also hidden in the UI until searched or explicitly opened.
- Admin writes require a verified Google session whose email is listed in `admins` (`is_admin()`).
- Teacher sign-in uses `TeacherCode` plus `TeacherID` as a light gate (teachers do not use Supabase Auth). Every teacher write goes through a `security definer` RPC (`teacher_upsert_assignment`, `teacher_upsert_timetable_slot`, `teacher_update_student_subject`, `teacher_log_activity`) that checks the code and TeacherID again on the server and restricts changes to that teacher's own assignments, timetable slots, and allowed student subject keys. Teachers cannot permanently delete records.
- `activity_log` is readable only by the admin.

---

## 11. Features

- **Home**: Quick navigation tiles with grade counts.
- **Students & Teachers**: Gallery, search, filters, sortable tables, curriculum badges (Extra Subject and missing track alerts), personal exam slips, and subject lists.
- **Dashboard & Classes**: Workload table, validation alerts, CSV/XLSX bulk importer, JSON backup, clear data, bulk stream assignment, and room capacity overrides.
- **Subjects & My subjects**: Grade-first assignment flows (`Whole class`, `No class: grade group`, `Whole grade`), subject list editor, and locked-student checks for teacher enrolment.
- **Timetable & My timetable**: Periods 0 to 9 (Monday to Thursday plus Friday times), venue clash warnings, free-period comparison for up to 5 teachers, and A4 landscape printing matching the school sheet.
- **Exams & Exports**: Per-grade papers, live venue capacity bars, invigilator and student clash checks, 4-slips-per-page A4 printouts, and per-class/per-group page-break name lists.
- **Attendance**: Matches `HR-10IN.pdf` (A4 landscape, 30 rows per page, boys then girls A to Z, optional auto-filled dates skipping calendar holidays/breaks, PDF print, and `.xlsx` export).
- **Calendar**: Month, Week, and Year views, colour-coded legend, CSV/ICS import and export, PNG export, and A4 landscape PDF printout.
- **Audit, Activity log & Settings**: Enrollment health filters, two-list student comparison, on-demand activity log, tab visibility controls, school branding, and per-device Colour picker.

---

## 12. Phone and Install Instructions

The app is an installable Progressive Web App (PWA) with an offline app shell and an IndexedDB snapshot of the last loaded public tables. Changes still require an internet connection.

- **Android (Chrome)**: Open the site URL in Chrome, tap the three-dot menu, and tap **Install app** or **Add to Home screen**.
- **iPhone / iPad (Safari)**: Open the site URL in Safari, tap the **Share** button, scroll down, and tap **Add to Home Screen**.

---

## 13. Supabase Free Plan Limits and Backups

Supabase Free plan limits:
- 500 MB database size
- 5 GB egress per month
- 200 concurrent Realtime connections
- 2 million Realtime messages per month
- Projects are paused after 1 week of inactivity

How this app keeps usage low:
- Loads only needed columns and tables per tab with `range()` pagination.
- Subscribes to Realtime only for the 4 active daily tables and unsubscribes when leaving a tab.
- Loads `activity_log` only on demand with a strict row limit (`50`, `100`, or `300`).
- Caches public snapshots in IndexedDB for offline opening.
- Includes `.github/workflows/keep-alive.yml` to ping the database twice a week.

Checking usage and backups:
- Check database size, egress, and Realtime counts under **Project Settings -> Usage** (or **Organization -> Usage**) in the Supabase dashboard.
- The Free plan does not include automatic backups. Use **Dashboard -> Download Backup (JSON)** regularly.
- Upgrading to the Supabase Pro plan prevents automatic inactivity pausing and enables scheduled backups.

---

## 14. Things to Check After Setup

- Academic calendar events (~74 seeded entries) and the attendance semester heading are transcribed from the draft 2026/2027 calendar PDF and are approximate; review them in the Calendar tab.
- Grade 10 and Grade 11 `Stream` values are left unset in the seed data until assigned in **Classes** (or edited per student).
- Non-class venue capacities (such as `Exam Hall`, labs, `Library`) are placeholder capacities; verify them under Exams/Venues.
- Ensure your admin Gmail matches in both `supabase-config.js` (`ADMIN_EMAIL`) and the `admins` table in Postgres.
- Ensure your Google Cloud OAuth and Supabase Auth Redirect URLs match your exact GitHub Pages path.
