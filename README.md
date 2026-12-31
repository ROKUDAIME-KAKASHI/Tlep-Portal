# TLEP Portal

Departments fill the Teaching Learning Evaluation Plan of each course for the 2026–27 even semester; the Office checks it
against the University's 53 points, then approves it or sends it back by mail (SPOC, with the HoD in copy).

It is a portal of its own: its own logins and its own database. From the Board of Studies portal it has only the structure
(departments, programmes, course lists), with the same codes, so that the two can be connected later.

## Start
Double-click `start.bat`, or run `venv\Scripts\python run.py`. It opens at http://localhost:8200.
The Office's first login is in `instance\first-login.txt`; the file is deleted when that password is changed.

1. **Logins**: make the departments' logins. Passwords are shown once.
2. **Course lists**: download the template, fill it, load it. Until then a department can type its courses.
3. **TLEPs**: how far each department is, each department's analysis, the checklist, approve or send back.

## What happens to a TLEP
1. The department fills it or uploads a file. It can be submitted with empty boxes, after a warning; the 53 points
   show them as not met. A wrong value (marks that do not add up, for example) must be corrected first.
2. On submitting, the 53 points are checked at once (`tlep/review.py`). What a TLEP cannot show by itself (approved lists,
   Bloom's levels, number of COs and sessions for the credits) is left for the Office.
3. The Office sees it within 20 seconds, on any open page, under **Waiting for you**.
4. The Office answers the rest, then approves it or sends it back. An approval can be undone; a mail that failed can go again.
   The department is told on its open page.
5. **Report to share** gives a report of a TLEP or of a department. Its link opens without a login until it is stopped. No email address is in it.

## The screens
They are in `frontend/` (React). After a change there: `cd frontend`, `npm install` (first time), `npm run build`. The portal serves
`frontend/dist`. What the screens ask the portal for is in `tlep/api.py`; the shared reports are in `tlep/reports.py`.

The **Workflow** button on the sign-in page opens `frontend/public/workflow.html`: how the portal works, on one short page, for anyone.

The Office's lists (TLEPs, Course lists, Logins) are separated by faculty and school (`frontend/src/components/DepartmentGroups.tsx`).
Kochi's departments have no faculty, so Kochi is a group of its own.

## Filling the portal from a folder of TLEP files
`venv\Scripts\python tools\load_tleps.py "C:\folder"` says which files can go in as drafts, and why the others cannot. Add `--save` to put them in;
`--undo` takes out those nobody has changed. Take a copy of the database first.

## MCP: using the portal from Claude

To keep everything in one file, ask Claude to use `export_all` with the Office's login. The file has names and emails: keep it private.

`tools/mcp_server.py` lets Claude (or another MCP client) use the portal through one login. It needs only Python and goes through the portal's own
pages, so a department's login still sees only its own TLEPs. The Office's login gets the review tools instead. Making logins and share links is left out.
Put it in the client's MCP settings, one entry for each login. Type the password there yourself; never in the chat or in this repository:

```json
{"mcpServers": {"tlep-portal": {
  "command": "C:/coding/TLEP Portal/venv/Scripts/python.exe",
  "args": ["C:/coding/TLEP Portal/tools/mcp_server.py"],
  "env": {"TLEP_URL": "http://localhost:8200", "TLEP_USER": "", "TLEP_PASSWORD": ""}}}}
```

For the portal online, `TLEP_URL` is its https address.

## Reading an uploaded file
`tlep/form.py` and `tlep/layouts.py` read it. The University's Word format says which COs an assessment measures ("COs assessed"),
not the marks of each. So the marks for each CO are optional; when given, they must add up to the weightage. A value is never made up:
what the file does not say is left empty for the department.

## Faculties and schools
`tlep/data/chart.json` is the University's chart for Bangalore: each department's faculty, school and name. It is put over the Board of
Studies' structure at every start. Kochi is not in it and stays as the Board of Studies has it.

## Which semesters are shown
Every programme runs in both terms. In the even term a semester is shown only when a batch can be in it: `tlep/data/started.json` has the year
each programme of the University's 2026-27 list started. A programme that is not in it keeps all its semesters, for its senior students.
A semester that has a TLEP is never hidden.

## Online: Vercel and Neon
Vercel runs the portal (`app.py`, `vercel.json`); Neon keeps the data. On this computer nothing changes: without `DATABASE_URL` it is `instance/tlep.db`.
In the Vercel project's settings: `DATABASE_URL` (Neon, the pooled address), `SECRET_KEY` (32 characters or more), `PUBLIC_URL`, the `SMTP_` ones,
and `OFFICE_PASSWORD` for the Office's first login if the logins are not copied. `tools/copy_to_neon.py` copies them, once, into an empty database.
Vercel takes uploads up to about 4 MB. The uploaded files are kept in the database, up to `FILES_MAX_MB` in all (300 online when it is not set). `frontend/dist` is in the repository: run `npm run build` before a commit that changes the screens.
Tests on Postgres: set `TEST_DATABASE_URL` to a throwaway database, never to the real one.

## Settings
- Links: set `PUBLIC_URL` to the portal's address. Without it a link has the address the Office opened the portal with; `localhost` opens on this computer only.
- Mail: copy `.env.example` to `.env` and fill in the mail server. Without it a TLEP is still sent back, and the page says the mail did not go.
- Term: `TERM` in `tlep/__init__.py`. A programme's last semester is in the structure (B.Tech 8, other UG 6, five-year LL.B. 10, PG 4 or 2).
- Checklist: `tlep/data/checklist.json`; what the portal answers by itself is in `tlep/review.py`.

## Data
`instance/` holds everything entered: `tlep.db` and the key that signs the logins. To back up, stop the portal and copy the folder.

To take the structure from BoS again (it only reads BoS): `<BoS>\venv\Scripts\python tools\export_from_bos.py <BoS> [<BoS>\venv\local_data.json]`,
then restart. What is new is added; nothing filled in is removed.

## Tests
`venv\Scripts\python -m pip install pytest reportlab`, then `venv\Scripts\python -m pytest`
