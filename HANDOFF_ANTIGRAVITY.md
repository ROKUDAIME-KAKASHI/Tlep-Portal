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
