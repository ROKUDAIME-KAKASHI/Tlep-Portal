# Done on 30 December 2026, second request

The user asked for these. A box is ticked as soon as that piece is done, with where it is in the code.

- [x] Are all 53 points really checked? Yes, in `tlep/review.py`, all 53 at every submit. 43 get their answer from the computer. 10 need a person's
  judgement and are left to the Office: 32, 33, 34, 35, 36, 38, 41, 45, 46, 51 (approved POs/WK, PSOs, levels, alignment). 13 is left too when no WK is given.
- [x] MCP: take out all the data in one file: tool `export_all` (`/api/export/<department>`). No logins, passwords or share links in it.
- [x] Departments add their own programmes: "Add programmes" on their home page: drop a Word, PDF or Excel file, or paste the names; check; add.
  Server: end of `tlep/courses.py`, `/api/dept/programmes` in `api.py`. Screen: `AddProgrammes.tsx`. MCP: `find_programmes`, `add_programmes`. `programmes.added`
  says who added it; only such a one, still empty, can be removed. The Office sees "Added by the department".
- [x] How much of each TLEP is filled: `form.done()`, kept in `tleps.done`, shown by `Guide.tsx` (`DoneBar`), and by faculty on the Office's home page.
- [x] Bluer and whiter colours (the hex values in `src`), a small grid behind the page and in empty boxes (`.grid-paper` in `index.css`),
  "What to do next" on the department's home page (`StepGuide`).
- [x] Workflow link in the header of every page, the phone too, and on the sign-in page without scrolling. `public/workflow.html` is now five short steps.
- [x] The workflow page moves (`frontend/public/workflow.html`, plain CSS and a little JavaScript, no new package): one TLEP travels through the five steps, each
  with a small scene; Back, Pause/Play, Next, arrow keys; "If approved / If sent back" at the end. It plays once and stops. With reduced motion (Windows: Settings, Accessibility, Visual effects) it stands
  still until "Play the animation" is pressed; without
  JavaScript or on paper it stands still and still says everything (each scene is drawn finished; the animations only lead up to it).
  The 10 squares in step 4 are the points in `review.py` that need a person: if that list changes, change them here too.
- [x] The portal on this computer has 50 real TLEPs as drafts, put in by `tools/load_tleps.py`; the two that were there are unchanged. 238 files were left
  out because the programme, code, title or semester is not certain (nothing is guessed). `--undo` takes out those nobody has changed.
  Three more were added by hand after the user's yes (24BSMS4C01 and 26BSMS104 under BG-JCR, 26BBA103 under MS-LBG), so 53 in all; `--undo` covers them too.
  List of the 253 left out, with the reason for each:
  `Downloads/TLEP files left out - reasons.xlsx` (not in git: it has staff names).
  Copy from before: `instance/backup before loading TLEPs 2026-12-30.db` (not in git).
- [x] Tests (`python -m pytest`: 65), looked at on computer and phone, `npm run build` done.

**Not done here, on purpose:** nothing is committed or pushed by Claude (the user pushed `d452117` at 12:58; the moving workflow page came after it). The live site is as it was. After the push it makes the two new columns by itself. To put the
same 50 drafts there: set `DATABASE_URL` to the live database in the terminal, take a copy (a Neon branch), run `tools/load_tleps.py "<folder>"` to look,
then with `--save`. The departments will see these drafts as theirs, so tell them first.

---

# Handoff, 30 December 2026 (from Claude): read this first

Older notes are below. **Everything here is saved in `C:\coding\TLEP Portal` and committed to local `main`, but NOT pushed.** The user commits and pushes
from Antigravity. Commit all of it together, `frontend/dist` too: the old `dist/assets/index-*` files are meant to be gone.

## What was asked
1. Build an MCP for the portal. 2. Sign in as every department, upload real TLEPs and check that it works. 3. Use several agents for it.

## Done
- **MCP**: `tools/mcp_server.py` (Python only, no new package). 12 tools for a department, 6 for the Office. How to connect it: README, "MCP".
  Tests: `tests/test_mcp.py`. The login is taken from the client's settings (environment), never typed in the chat.
- **Tested** on a trial copy (temporary database, no mail, never `instance/`): all 49 departments signed in and tried in the browser, and
  about 180 uploads by six agents, compared with the documents. Browser again with the finished code: 45 of the 49 uploaded, 37 submitted,
  8 stopped because numbers in the document do not agree, 4 have no programmes (below). No page or server errors.
- **Serious, fixed**: two PDFs uploaded at the same moment got each other's text, across departments. PyMuPDF is not made for threads.
  `_pdf_blocks` in `tlep/form.py` now reads one PDF at a time (`_ONE_PDF`). Do not take the lock away.
- **Fixed**: the same Word file was read differently from run to run (tables inside a cell skipped at times): `_docx_blocks` kept `id()`s.
- **Fixed in the reader** (`tlep/form.py`, `tlep/layouts.py`), over 294 real files, number of files with the part left empty:
  course outcomes 52 -> 18, sessions 59 -> 30, assessments 85 -> 48. Also: outcomes written as lines, "Assessment Details" tables, lab
  "Experiment" plans, session ranges with a long dash, headings no longer taken as books, sessions or assessments, placeholders
  ("[To be filled]", "____") left empty, codes with brackets or a note, pass marks, fees, prerequisites, the attainment table no longer
  overwriting the CO-PO mapping, "HOURS" no longer leaving "OURS" in module titles.
- **Semester** is read from the document when it says it (`_semester` in `form.py`, `_detect_semester` in `dept.py`). One that is not running
  is still asked, never guessed.
- Earlier, also committed to local main: Workflow page and button, departments by faculty and school, Back/Forward buttons, scroll place kept.

## New look of the whole portal (30 December 2026, committed to local main, not pushed)

Asked: a login page that is not static, then the whole UI again. Only the screens changed; the server, the rules and the data did not.

- **Login:** `components/LoginScene.tsx` shows one TLEP go Upload, Fill, Check, Approved, with Play and Pause. It rests after two rounds. Where the computer has animations turned off it stands still until Play is pressed.
- **Menu:** `AppShell.tsx`. Computer: blue bar at the left (`.rail`). Below 1024px: bar at the bottom (`.dock`); its height is `--dock` in `index.css`, so anything that sticks to the bottom uses `bottom-[calc(var(--dock)+12px)]`.
- **Shared parts:** `ui/page.tsx` has `PageHead`, `PanelHead`, `Notice`, `StatusRail` (the five statuses, also the filter) and `PointGrid` (the 53 points as squares). Use these on a new page, and `buttonVariants` for a link that looks like a button.
- **Review page:** the squares and Approve, Send back, Save stay at the right. A square opens its point.
- **Style:** font Hanken Grotesk, kept in `public/fonts` (open licence beside it). Blue `#1d56c4` / `#12408f`, green `#0a7d4b`, amber `#c77700`, red `#c93535`. A status always has an icon or a word, never colour alone. Text is 12px or more.
- `ui/grid-pattern.tsx` was removed; nothing used it.
- `workflow.html` has the same font.
- After any screen change run `npm run build` in `frontend`; `frontend/dist` is what the portal serves.

## Front page before the login (30 December 2026, committed to local main, not pushed)

- `/` shows `frontend/public/welcome/index.html` to a person who is not signed in. A signed-in person still goes to their own page. The rule is in `spa()` in `tlep/api.py`.
- It is a plain page, not React. Edit `index.html` by hand, then run `npx vite build` in `frontend/`. The files in `welcome/assets/` belong to the design kit; do not edit them.
- Sign in goes to `/login`; Watch the workflow goes to `/workflow.html`. The course names in its pictures are made up.
- It says 53 points (29 + 24) and 12 parts of the form. If the checklist or the form changes, change these words too.
- Test: `test_the_front_page_shows_before_the_login_only`. All 66 tests pass.

## Faster pages, schools by campus, upload check (31 December 2026, committed as `e913f22`)
- Slowness: each full page load was held 0.7 s by the loading screen (`App.tsx`), and the font, pictures and script were asked for again each time. The loading screen now comes only after 0.4 s of waiting; `/assets/*` is kept for a year (its names change with each build), fonts and pictures for a day (`tlep/__init__.py`). Pages and data are never kept. Full load 0.9 s before, 0.1 to 0.2 s after, on this computer.
- Online: `tlep/db.py` opened a new connection to Neon for every request. Now up to 4 are kept open for each server (`Kept`), each with one request at a time; one that Neon closed is noticed and replaced. All tests also pass on a local Postgres. With a database 4 ms away: `/api/me` 44 to 16 ms, Office home 80 to 45 ms. Not measured on the live site.
- To check online: Neon's region should be Singapore (`aws-ap-southeast-1`), because Vercel runs in Singapore (`sin1`). In another region every click stays slow whatever the code does.
- Office lists (TLEPs, Course lists, Logins) are headed "Schools": buttons All campuses, Bangalore, Kochi, then the faculties (Bangalore) or schools (Kochi). No numbers on the buttons or headings. `components/DepartmentGroups.tsx`; the address keeps `?campus=&faculty=&school=`.
- A file with no course code: the semester, code and title boxes open by themselves and the file is kept (`ASK_COURSE` in `tlep/dept.py`).
- Uploads tried on a trial copy with 12 real files (Word, PDF, Excel): 11 read, the old .doc refused with what to do. Submit, Office checklist, Word download and phone also tried.

## Many logins in one browser, and "Create login" (31 December 2026, committed to local main, not pushed)
- Started in Antigravity (a cookie for each role, a token for each tab in `sessionStorage`), finished by Claude.
- Each tab keeps the login it was opened with: `/api/me` gives the tab its token (`App.tsx`). Before, a tab without one changed department when someone else signed in.
- The sign-in page always shows the form. If someone is signed in already, it says who, with "Continue as". The menu button "Another login" was taken out (31 December 2026): for a second department, open `/login` in a new tab.
- Sign out closes every tab of that login only, and goes to the sign-in page. Before, it could land inside another department.
- The cookie ends when the browser is closed (`set_role_cookie` has no age), because many people share a computer. A browser set to reopen its old tabs can keep it.
- Logins page: "Create login" (department, mail ID or username; the portal makes the password, shown once). Many logins for one department, each with
  "New password"; those made this way can be removed, the main one (the department's code) cannot. No mail is sent and no mailbox is made.
  Server: `add_login` in `auth.py`, `POST` and `DELETE /api/office/logins` in `api.py`. The answer of `GET /api/office/logins` now has `logins` (a list) for each department.
- Tests: `test_the_office_makes_more_logins_for_a_department`, `test_a_browser_forgets_the_login_when_it_is_closed_and_a_tab_gets_its_own`.

## The Office logs in as a department (31 December 2026, not committed)
- "Log in as" for each department on the Logins page, and "Log in as department" on a department's page. It opens a new tab; the Office's tab and login stay.
- No password is used or changed, and it works for a department without a login. A yellow line says whose portal it is, with "Back to the Office".
- What is changed there is saved under the Office's name ("Last saved by Office of Academic Affairs") and in the log ("opened as department").
- How: `/office/as/<code>` (`App.tsx`) asks `POST /api/office/as/<code>` for a token with `as`; `as_department` in `auth.py` turns it into the department.
  Only the tab's token, never a cookie. It ends when the Office's password changes. The password page is closed there.
- Tests: `test_the_office_logs_in_as_a_department`, `test_a_department_cannot_log_in_as_another`.

## Create passwords for many departments (31 December 2026, not committed)
- Logins page, "Create passwords": for every department, one campus, one faculty (Bangalore) or one school. It starts with what the list is filtered to.
- "Only those nobody has signed in with" is chosen at first; "All of them" also signs out the logins in use, and says how many.
- Only the main login of each department (its code). Shown once, with "Download the list" (school and faculty are in the file now). No mail is sent.
- Server: `POST /api/office/logins/many` with `{depts, used}`, `set_logins` in `auth.py`: all are saved, or none.
- Test: `test_the_office_makes_passwords_for_many_departments`.

## Tracking: course counts, last date, pending list, Excel (31 December 2026, committed to local main, not pushed)
- Department's first page: "How many courses do you have this semester?", a box for each programme and even semester running now (0: none). A step in "What to do next".
- Office menu: "Pending". The last date (each department sees it with the days left; uploading is not stopped after it), what is still to submit by
  department, programme and semester, and "Download Excel" (sheets: Departments, Still to come, TLEPs).
- How many are expected: what the department typed; else what the course list has; never fewer than the TLEPs there are. "Submitted" is submitted or approved.
- TLEPs of odd semesters are not counted there (the page says how many). They stay in the other pages and totals as before. No mail is sent.
- Server: `tlep/track.py`, the new table `expected` (made by itself at the next start, on Neon too), the last date in `meta`. Screens: `components/Tracking.tsx`, `pages/OfficePendingPage.tsx`.
- Not done: reminders by mail; `tools/copy_to_neon.py` does not copy the counts.
- Tests: `test_course_counts_and_what_is_still_to_come`, `test_the_status_excel`, `test_the_last_date`.

## Still open
- 10 of the 294 files are refused: scans, with no text in them.
- ERP PDFs with "Assessment Method | No Of Activity | For CA | Marks Each": these assessments are not read (marks = number x marks each).
- Titles missing in some files (the code is shown in their place), and text of Kannada PDFs is garbled.
- The same assessments given in two tables are counted once only when the table has a column for each CO. No real file needed more.
- A department with no programmes sees only "No programmes found". A clearer sentence would help (needs a rebuild of `frontend/`).
- Programme outcomes and learning outcomes: many files give only the codes, or nothing.

## For the user to decide
- **Four departments have no programmes, so they cannot upload anything**: AHS-KCH (Allied Healthcare, Kochi), CB-KCH (Chemistry and
  Biochemistry, Kochi), HSS-KCH (Humanities, Kochi), JAIN-KCH (Jainology). The programmes must come from the University; do not make them up.

## How to check a change
- `venv\Scripts\python -m pytest -q` (60 tests passed on 30 December)
- `tools/compare_reading.py` (its first lines say how) with the files in `C:\Users\jljga\Downloads\TLEP files from Drive`. A line under "less"
  must be something that was never right. Its output holds staff names: keep it out of the repository.
- After a change in `frontend/`: `npm run build` there. Restart `run.py` after a change in `tlep/`.

## Rules from the user
Do not push unless told. No passwords, keys, addresses or share links in code, tests, documents or commits. Do not test on `instance/` or on
the live site. Do not touch the Board of Studies repository or `C:\coding\TLEP SAVER`. Kochi's list stays as it is.

---

# Handoff Note (2026-12-29)

Changes saved directly in `C:\coding\TLEP Portal` (not a git repo). Original pre-edit copies from the Claude session remain untouched in `C:\Users\jljga\AppData\Local\Temp\claude\s\868973935787\scratchpad\` (`form_before.py`, `review_before.py`).

## Files Modified
- `tlep/layouts.py`:
  - `dimension()`: ignore guideline rows containing `Target:`, `Primary Dimension`, or `Secondary Dimension`.
  - `names()`: strip `(Primary)`, `(Secondary)`, `(Supporting)`, `(Major)`, `(Minor)`, `(Terminology...)` (including unclosed parens) and split on `)` as well.
  - `table()`: match `LO Addressed` / `LO Covered` / `LO Linked` / `LO Mapped` / `LO Ref` / `LO Code` / `LO ID` / `LOs` columns in the pedagogy table; skip `CA Subtotal`, `Sub Total`, and `Grand Total` rows in assessment tables.
- `tlep/form.py`:
  - `checks(d, credit_rule=True, require_co_marks=True)`: only enforce `sum(CO marks) == weightage` when `require_co_marks` is True or `r["co"]` is non-empty (fixes false failures on uploaded 2026 Word TLEPs that use tick-only CO-CA matrices; web form submission stays strict).
  - `checks()` and `_table()`: ignore dimension guideline rows with `Target:` / `Primary Dimension` / `Secondary Dimension`; skip `Subtotal` / `Grand Total` rows in print-format assessment table.
- `tlep/review.py`:
  - `VERBS`: added `appreciate`, `articulate`, `conceive`, `deliver`, `engage`; `_LEAD` now also strips leading `CO#` prefixes.
  - `review()`: passes `require_co_marks=sure` to `tf.checks(...)`.
  - Point 25 (Summative): on uploaded files (`sure=False`), mark `na` when `ue_max == 0`, and leave `None` (reviewer hint) when `ue_max` is present but `ue_pass` / `question_paper_marks` are absent.
  - Point 47 (In-class assessment sessions): on uploaded files, also match `_CLASS_ASSESSMENT` in `mode + " " + topic`.
  - Point 48 (Experiential Learning): removed `hands[ -]on` from `_EXPERIENTIAL` so ordinary lab sessions are not marked as experiential learning.
  - Point 50 (Assessment calendar aligned): on uploaded files, return `yes` when all CA components have dates/weeks (`when`) even if session rows do not repeat `CA-1` literals; also search `pedagogy` for code mentions.

## Verification
- **Tests:** `40 passed in 10.81s` (`venv\Scripts\python.exe -m pytest tests -q`).
- **Benchmark:** saved to `C:\Users\jljga\AppData\Local\Temp\claude\s\868973935787\scratchpad\bench3.json` (228 files, 210 read).
- **Agreement vs 60 finished Office reviews (`agree.py`):** **74.5% -> 80.4%** (1,555 / 1,935 answered; 1,168 left to reviewer):
  - Pt 25 (Summative): `4/50` -> `15/0` (left 45)
  - Pt 49 (Assessment distribution): `7/47` -> `38/16`
  - Pt 50 (Assessment calendar): `7/34` -> `31/10`
  - Pt 48 (Experiential Learning): `25/32` -> `35/22`
  - Pt 37 (Bloom's verbs): `46/9` -> `49/6`
  - Pt 44 (Dimensions aligned): too strict `20 -> 15`
  - Pt 20 (Pedagogy/LO mapping): too strict `12 -> 11`
- **Portal status:** running on `http://localhost:8200` via `venv\Scripts\python.exe run.py`.

## Remaining Work for Claude
1. **Group B samples:** `scratchpad\tleps\B\` has `files.json`, `done.json`, `todo.txt` (179 lines), and 5 sheets in `sheets/` (`CSE`, `CSIT`, `ECE`, `ECO`, `EEE`), but `samples\` is empty. Fetch via Google Drive MCP and re-run `bench.py`.
2. **Point 31 (Notional hours) — policy split among reviewers:** Engineering reviewers expect `(L+T+P+E) * 15`, while BBA/B.Com reviewers expect `credits * 30` (portal currently enforces `HOURS_A_CREDIT = 30`). Confirm with user before changing.
3. **Points 1, 3, 8 (Dept / Semester / Academic Year):** `review.py` still hardcodes `yes` because the portal files each TLEP under them. On raw uploaded files, reviewers marked `no`/`partially` on 47/60 (Year), 18/60 (Semester), and 16/60 (Dept). Decide whether `sure=False` should check inside the document.
4. **Further tuning / review:**
   - **Point 21 (Session Plan):** 16 agree, 41 differ (37 too strict) — PDF/Word reader leaves `module` or `references` empty on some layouts.
   - **Point 47 (In-class assessment):** 37 agree, 20 differ (10 too strict, 10 too kind) — `_CLASS_ASSESSMENT` includes generic `assessment` which may be matching ordinary topics.
   - **Point 44 (Dimensions):** 15 still too strict (e.g., `Research` vs `Research Experience`, `IP` not listed in BoS dimensions).
   - **Point 40 ("Each CO does not map to atleast one PO"):** verify whether reviewers want COs mapping to ALL POs flagged as `no` (currently treated as "no CO left unmapped").
   - **Point 53 (Specific Skills):** 11 agree, 23 differ (all too kind — reviewers marked `no` / "Component Missing" even when `skill` exists in the pedagogy table).
   - **Checklist gap:** `agree.py` noted extra items in some department workbooks not in `checklist.json`: `Contact Hours` (24), `Experiential Hours` (24), `Skill / Practice Hours` (10), `Experiential Learning Hours` (10), and their L-T-P-E alignment checks (10 each).
5. **Re-run** `pytest` and restart the portal if further edits are made.

## UI Upgrade (2026-12-29)
- Added official vanilla **Motion** engine (`tlep/static/vendor/motion.js`) + choreography script (`tlep/static/ui.js`): staggered KPI/work/door entrances, animated counters, `scaleX` progress bars, radial report ring sweep, pointer-tracking spotlight glow, tab transitions, live badge pop, and toast enter/exit integrated into `tlep/static/live.js`. Respects `prefers-reduced-motion`.
- Added crisp inline **Lucide-style SVG icon sprite** (`tlep/templates/_icons.html`) included once in `base.html` (zero external CDN dependencies).
- Added `tlep/static/modern.css` (loaded after `base.css` and `tlep.css`): frosted sticky navbar, segmented pill tabs, bento KPI tiles, spotlight cards, semantic dot pills, refined buttons/inputs/file picker, architectural SVG vector grid on `login.html`, frosted sticky footers, responsive + print safe.
- Updated templates: `base.html`, `login.html`, `password.html`, `_steps.html`, `dept/home.html`, `dept/tlep.html`, `dept/programme.html`, `office/home.html`, `office/_inbox.html`, `office/department.html`, `office/tlep.html`, `office/courses.html`, `office/logins.html`, `office/send_back.html`, `report/_share.html`.
- Re-ran tests: `40 passed in 10.77s`. Portal restarted at `http://localhost:8200`.

## Rollout: files kept, many files, corrections (31 December 2026, committed to local main, not pushed)
- **The uploaded file is kept** (`tlep/files.py`, table `files`, made by itself at the next start). The newest 3 of each TLEP. Department and Office download it from the TLEP page, always as a download. Online all files together stop at 300 MB (`FILES_MAX_MB` changes it): past it the TLEP is still made and the person is told. The Pending page shows the room used. TLEPs uploaded before this have no file.
- **Many files at once** (`frontend/src/components/ManyFiles.tsx`): dropped together, read one after another under one programme. One that cannot be read never stops the others; one without a clear code or semester is done alone.
- **Send back with what is wrong and what is needed**: every point in `tlep/data/checklist.json` now has `need` (what a right answer is) and `at` (the part of the form). They are in the letter, on the Office's checklist, and in "What to correct" on the department's page. `V.fixes` decides each point: `done` when the computer finds it in order in the form as it is now, `open`, or `eye` when only the Office can tell (also when the Office said No to a point the computer had passed: `returned.eye`). To change the words, edit `need` only.
- "Your TLEPs" on the first page now lists all, not 6. A damaged or locked file has its own message.
- Tried: 24 departments uploading together on one computer, none lost. Word is read in about 0.2 s, PDF in 3 to 8 s.
- Not used by the running portal: the old page functions in `tlep/office.py` and `tlep/dept.py` (those with `render_template`; their blueprints are not registered), and `tools/` except `copy_to_neon.py`. Left as they are until the rollout is over.
