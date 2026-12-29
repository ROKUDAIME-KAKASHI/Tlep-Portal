/* The TLEP form (app/tlep.py): one course's boxes, saved by themselves a moment
   after each change. The boxes, what is not filled and the document reader are
   the server's (app/tlep_form.py); this draws them. */
(function () {
'use strict';
const $ = s => document.querySelector(s);
const E = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const F = JSON.parse($('#tlep-data').textContent), D = F.data, RO = F.read_only;
let REV = F.rev, points = F.points, gaps = F.gaps, checks = F.checks, fresh = new Set(), dirty = false, saving = null, timer, stuck = false;

async function call(url, body) {
  let r;
  try { r = await fetch(url, { method: 'POST', credentials: 'same-origin', ...(body instanceof FormData ? { body } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }); }
  catch (e) { throw new Error('No connection. What you typed is still on this page; it will be saved when you are online.'); }
  const b = r.redirected ? null : await r.json().catch(() => null);
  if (r.ok && b && b.ok) return b;
  const out = r.redirected || r.status === 401;
  const e = new Error(out ? 'You are signed out. Copy anything you typed just now, then sign in again.' : (b && b.error) || 'Something went wrong. Please try again.');
  e.status = out ? 401 : r.status; throw e;
}

// ---- boxes. data-p is the path of the box in the form, e.g. sessions.3.topic
const at = p => p.split('.').reduce((o, k) => (o == null ? o : o[k]), D);
function put(p, v) { const k = p.split('.'), last = k.pop(); k.reduce((o, x) => o[x] ??= {}, D)[last] = v; fresh.delete(p); }
const box = (p, label, attrs = '') => `<input type="text" data-p="${p}" aria-label="${E(label)}" value="${E(at(p))}" ${attrs}>`;
const area = (p, label) => `<textarea data-p="${p}" aria-label="${E(label)}" rows="1">${E(at(p))}</textarea>`;
const pick = (p, label, opts) => `<select data-p="${p}" aria-label="${E(label)}">${opts.map(([v, t]) => `<option value="${E(v)}"${String(at(p) ?? '') === String(v) ? ' selected' : ''}>${E(t)}</option>`).join('')}</select>`;
const del = (sec, i, what) => RO ? '' : `<button class="btn btn-ghost btn-sm" type="button" data-del="${sec}.${i}" aria-label="Remove ${E(what)}">Remove</button>`;
const td = (label, inner, cls = '') => `<td data-label="${E(label)}"${cls ? ` class="${cls}"` : ''}>${inner}</td>`;
const rows = (heads, body) => `<div class="scroll"><table class="rows"><thead><tr>${heads.map(h => `<th${h[1] ? ` style="width:${h[1]}"` : ''}>${h[0]}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
const next = (list, key, pre = '') => { const m = Math.max(0, ...list.filter(r => r[key].startsWith(pre) && /\d+$/.test(r[key])).map(r => +r[key].match(/\d+$/)[0])) + 1; return m; };
const two = n => String(n).padStart(2, '0');

const ADD = {
  pos: [['Add a PO', () => ({ code: 'PO' + two(next(D.pos, 'code', 'PO')), text: '' })], ['Add a PSO', () => ({ code: 'PSO' + two(next(D.pos, 'code', 'PSO')), text: '' })]],
  wks: [['Add a WK', () => ({ code: 'WK' + next(D.wks, 'code'), text: '' })]],
  los: [['Add a learning outcome', () => ({ code: 'LO' + next(D.los, 'code'), text: '' })]],
  dimensions: [['Add a dimension', () => ({ name: '' })]],
  activities: [['Add a row', () => ({ co: '', pedagogy: '', skill: '', activity: '', dimension: '', lo: '' })]],
  cos: [['Add a course outcome', () => ({ code: 'CO' + two(next(D.cos, 'code')), text: '', level: '', po: {} })]],
  modules: [['Add a module', () => ({ no: String(next(D.modules, 'no')), title: '', hours: '', topics: '' })]],
  books: [['Add a book', () => ({ kind: 'Text Book', title: '' })]],
  sessions: [['Add a session', () => { const l = D.sessions[D.sessions.length - 1]; return { module: l ? l.module : '', session: String(next(D.sessions, 'session')), topic: '', references: '', pedagogy: '', co: '', mode: '' }; }]],
  assessments: [['Add an assessment', () => ({ code: 'CA-' + next(D.assessments, 'code', 'CA'), name: '', weight: '', dimension: '', when: '', co: {} })]],
};
const HINT = {
  course: 'Real-world application: which assessment uses a real problem, and how. Use of AI: how students may use AI here, or "Not used".',
  wks: 'Only if your programme uses WK (engineering). Others may leave it empty.',
  los: 'The outcomes of the year this semester belongs to.',
  dimensions: 'The assessment dimensions your Board of Studies approved. They can then be chosen below.',
  activities: 'For each course outcome: how it is taught, the skill it gives, and the dimension and learning outcome it serves.',
  mapping: 'How strongly each course outcome supports each programme outcome: 1 low, 2 medium, 3 high. The averages are worked out for you.',
  sessions: 'For a test or an assignment, write CA-1, CA-2 … under Mode of delivery; module, references and CO may then stay empty.',
  assessments: 'Marks of each assessment, its dimension, the date or week it is held, and how the marks are shared among the course outcomes.',
};
const GROUPS = [
  ['Setup', ['course']],
  ['Outcomes', ['pos', 'wks', 'los', 'cos', 'mapping']],
  ['Teaching Plan', ['dimensions', 'activities', 'modules', 'books', 'sessions']],
  ['Evaluation', ['assessments']],
];
const outcomes = k => rows([['Code', '82px'], ['Description'], ['', '88px']], D[k].map((r, i) => `<tr><td><b>${r.code}</b></td>${td('Description', area(`${k}.${i}.text`, r.code + ' description'))}<td>${del(k, i, r.code)}</td></tr>`).join(''));
// the COs or LOs of a row, as compact uniform single-line toggle buttons
const codes = (sec, i, key, list, label, none) => `<div class="cos" role="group" aria-label="${E(label)}" data-box="${sec}.${i}.${key}">${list.map(c => `<button type="button" data-co="${sec}.${i}.${key}.${c.code}" aria-pressed="${D[sec][i][key].split(', ').includes(c.code)}" aria-label="${c.code}" title="${E(c.code)}">${+c.code.slice(2)}</button>`).join('') || `<span class="muted small">${none}</span>`}</div>`;
const num = v => { const m = String(v ?? '').match(/\d+(?:\.\d+)?/); return m ? +m[0] : 0; };
const coSum = r => Object.values(r.co || {}).reduce((a, b) => a + num(b), 0);
const assessSummary = () => {
  const caRows = D.assessments.filter(r => !/\b(ESE|UE)\b|end[ -]sem/i.test((r.code || '') + ' ' + (r.name || '')));
  const caSum = caRows.reduce((a, r) => a + num(r.weight), 0);
  const caMax = num(D.course.ca_max), ueMax = num(D.course.ue_max);
  const ok = !caMax || Math.abs(caSum - caMax) < 0.01;
  return `<div class="assess-sum" id="assess-sum">
    <div class="as-tile ${ok ? 'is-ok' : 'is-warn'}"><small>CA allocated</small><b>${caSum || 0}${caMax ? ` / ${caMax}` : ''}</b></div>
    <div class="as-tile"><small>End-sem (UE)</small><b>${ueMax || '–'}</b></div>
    <div class="as-tile"><small>Total marks</small><b>${(caMax || caSum) + ueMax || '–'}</b></div>
    <div class="as-tile"><small>Components</small><b>${D.assessments.length}</b></div>
  </div>`;
};
const BODY = {
  course: () => `<div class="grid"><div><label for="tl-sem">Semester</label><input type="text" id="tl-sem" value="${F.semester}" readonly></div>${F.spec.course.map(([k, label, need]) => { const p = 'course.' + k, long = F.spec.long.includes(k), big = long || k === 'programme';
    return `<div${big ? ' class="wide"' : ''}><label for="${p}">${E(label)}${need ? '' : ' <span class="muted">(optional)</span>'}</label>${long ? `<textarea id="${p}" data-p="${p}" rows="3">${E(at(p))}</textarea>` : `<input type="text" id="${p}" data-p="${p}" value="${E(at(p))}"${k === 'ltpe' ? ' placeholder="3-1-0-0"' : ''}${['programme', 'course_code', 'course_title'].includes(k) ? ' readonly' : ''}${k === 'email' ? ' inputmode="email"' : ''}>`}</div>`; }).join('')}</div>`,
  pos: () => outcomes('pos'), wks: () => outcomes('wks'), los: () => outcomes('los'),
  dimensions: () => rows([['Dimension'], ['', '88px']], D.dimensions.map((r, i) => `<tr>${td('Dimension', box(`dimensions.${i}.name`, `Dimension ${i + 1}`))}<td>${del('dimensions', i, r.name || 'dimension ' + (i + 1))}</td></tr>`).join('')),
  activities: () => rows([['CO', '1%'], ['Pedagogy', '20%'], ['Skill', '16%'], ['Learning activity', '22%'], ['Dimension', '16%'], ['LO', '1%'], ['', '84px']], D.activities.map((r, i) => { const n = 'Row ' + (i + 1);
    return `<tr>${td('CO', codes('activities', i, 'co', D.cos, n + ' course outcomes', 'Add COs first'), 'col-cos')}${[['pedagogy', 'Pedagogy'], ['skill', 'Skill'], ['activity', 'Learning activity']].map(([k, l]) => td(l, area(`activities.${i}.${k}`, `${n} ${l.toLowerCase()}`))).join('')}${td('Dimension', box(`activities.${i}.dimension`, n + ' dimension', 'list="dims"'))}${td('LO', codes('activities', i, 'lo', D.los, n + ' learning outcomes', 'Add LOs first'), 'col-cos')}<td>${del('activities', i, n)}</td></tr>`; }).join('')),
  cos: () => rows([['Code', '82px'], ['At the end of the course the student will be able to'], ["Bloom's level", '185px'], ['', '88px']], D.cos.map((r, i) => `<tr><td><b>${r.code}</b></td>${td('Description', area(`cos.${i}.text`, r.code + ' description'))}${td("Bloom's level", pick(`cos.${i}.level`, r.code + " Bloom's level", [['', 'Choose']].concat(F.spec.levels.map(l => [l, l]))))}<td>${del('cos', i, r.code)}</td></tr>`).join('')),
  mapping: () => !D.cos.length || !D.pos.length ? '<p class="muted">Add the programme outcomes and the course outcomes above; the table then appears here.</p>'
    : `<div class="scroll"><table class="map"><thead><tr><th>CO</th>${D.pos.map(p => `<th title="${E(p.text)}">${p.code}</th>`).join('')}</tr></thead><tbody>${D.cos.map((c, i) => `<tr><td><b>${c.code}</b></td>${D.pos.map(p => `<td>${pick(`cos.${i}.po.${p.code}`, `${c.code} to ${p.code}`, [['', '–'], ['1', '1'], ['2', '2'], ['3', '3']])}</td>`).join('')}</tr>`).join('')}<tr><td><b>Average</b></td>${D.pos.map(p => `<td><b data-avg="${p.code}">${avg(p.code)}</b></td>`).join('')}</tr></tbody></table></div>`,
  modules: () => rows([['Module', '92px'], ['Title', '28%'], ['Hours', '86px'], ['Topics'], ['', '88px']], D.modules.map((r, i) => `<tr><td><b>Module ${r.no}</b></td>${td('Title', area(`modules.${i}.title`, `Module ${r.no} title`))}${td('Contact hours', box(`modules.${i}.hours`, `Module ${r.no} contact hours`, 'inputmode="decimal"'))}${td('Topics', area(`modules.${i}.topics`, `Module ${r.no} topics`))}<td>${del('modules', i, 'module ' + r.no)}</td></tr>`).join('')),
  books: () => rows([['Type', '180px'], ['Author, title, edition, publisher, year'], ['', '88px']], D.books.map((r, i) => `<tr>${td('Type', box(`books.${i}.kind`, `Book ${i + 1} type`, 'list="kinds"'))}${td('Author, title, edition, publisher, year', area(`books.${i}.title`, `Book ${i + 1}`))}<td>${del('books', i, 'book ' + (i + 1))}</td></tr>`).join('')),
  sessions: () => rows([['#', '68px'], ['Module', '130px'], ['Topic', '20%'], ['References', '17%'], ['Pedagogy & activity', '17%'], ['CO', '1%'], ['Mode', '130px'], ['', '84px']], D.sessions.map((r, i) => { const n = 'Session ' + (r.session || i + 1);
    return `<tr>${td('Session', box(`sessions.${i}.session`, n + ' number'))}${td('Module', pick(`sessions.${i}.module`, n + ' module', [['', 'None']].concat(D.modules.map(m => [m.no, `${m.no}. ${m.title}`.slice(0, 60)])).concat(r.module && !D.modules.some(m => m.no === r.module) ? [[r.module, r.module]] : [])))}${td('Topic', area(`sessions.${i}.topic`, n + ' topic'))}${td('References and readings', area(`sessions.${i}.references`, n + ' references'))}${td('Pedagogy and activity', area(`sessions.${i}.pedagogy`, n + ' pedagogy'))}${td('CO', codes('sessions', i, 'co', D.cos, n + ' course outcomes', 'Add COs first'), 'col-cos')}${td('Mode of delivery', box(`sessions.${i}.mode`, n + ' mode of delivery', 'list="modes"'))}<td>${del('sessions', i, n)}</td></tr>`; }).join('')),
  assessments: () => assessSummary() + rows([['No.', '82px'], ['Instrument'], ['Weight', '84px'], ['Dimension', '16%'], ['When', '110px'], ...D.cos.map(c => [c.code, '64px']), ['CO sum', '78px'], ['', '84px']], D.assessments.map((r, i) => { const n = r.code || 'Assessment ' + (i + 1), w = num(r.weight), cs = coSum(r), ok = !w || Math.abs(cs - w) < 0.01;
    return `<tr>${td('No.', box(`assessments.${i}.code`, `Assessment ${i + 1} number`))}${td('Assessment instrument', area(`assessments.${i}.name`, n + ' instrument'))}${td('Weightage', box(`assessments.${i}.weight`, n + ' weightage', 'inputmode="decimal"'))}${td('Dimension', box(`assessments.${i}.dimension`, n + ' dimension', 'list="dims"'))}${td('Date or week', box(`assessments.${i}.when`, n + ' date or week', 'placeholder="Week 6"'))}${D.cos.map(c => td(c.code, box(`assessments.${i}.co.${c.code}`, `${n} marks for ${c.code}`, 'inputmode="decimal"'))).join('')}${td('CO sum', `<span class="co-sum ${cs ? (ok ? 'is-ok' : 'is-bad') : 'is-empty'}" data-cosum="${i}">${cs || 0}${w ? '/' + w : ''}</span>`, 'c')}<td>${del('assessments', i, n)}</td></tr>`; }).join('')),
};
function avg(p) { const v = D.cos.map(c => +(c.po[p] || 0)).filter(Boolean); return v.length ? (v.reduce((a, b) => a + b) / v.length).toFixed(2) : '–'; }

function section(key) { const el = $('#b-' + key); if (el) { el.innerHTML = BODY[key](); marks(); } }
function page() {
  const secs = F.spec.sections;
  $('#tlep').innerHTML = `<nav id="tl-nav" aria-label="Parts of the form"></nav><div>
    ${RO ? '' : `<section class="panel" aria-labelledby="h-up"><div class="up"><div><h2 id="h-up">Already have a TLEP document?</h2><p class="muted">Upload it and the form is filled from it. Word, PDF or Excel. What you have typed is not replaced.</p></div>
      <button class="btn btn-ghost" id="choose" type="button">Upload a document</button><input type="file" id="file" class="sr-only" tabindex="-1" aria-hidden="true" accept=".docx,.doc,.pdf,.xlsx,.xlsm"></div><div class="msg" id="upmsg" role="status"></div></section>`}
    ${secs.map(([k, label], idx) => {
      const prev = secs[idx - 1], nxt = secs[idx + 1];
      return `<section class="panel tl-sec" id="s-${k}" aria-labelledby="h-${k}"><div class="head head-row"><div><h2 id="h-${k}">${E(label)}</h2>${HINT[k] && !RO ? `<p class="muted">${HINT[k]}</p>` : ''}</div><span class="tl-badge" data-sec-badge="${k}"></span></div><div id="b-${k}">${BODY[k]()}</div><div class="sec-foot">${ADD[k] && !RO ? `<div class="acts">${ADD[k].map((a, i) => `<button class="btn btn-ghost btn-sm" type="button" data-add="${k}.${i}">+ ${a[0]}</button>`).join('')}</div>` : '<span></span>'}<div class="sec-jump">${prev ? `<a class="small muted" href="#s-${prev[0]}">← ${E(prev[1])}</a>` : ''}${nxt ? `<a class="small" href="#s-${nxt[0]}">${E(nxt[1])} →</a>` : ''}</div></div></section>`;
    }).join('')}
    <div class="bar"><p id="state" class="muted" role="status"></p><a class="btn btn-ghost" data-no-loader href="${E(F.urls.word)}">Download as Word</a>${RO ? '' : '<button class="btn" id="check" type="button">Check and submit</button>'}</div></div>
    <dialog id="tl-dlg" aria-labelledby="dt"></dialog>
    <datalist id="modes">${['CLASS ROOM DISCUSSION', 'LECTURE WITH PPT', 'CHALK & TALK', 'CASE STUDY', 'PRESENTATION', 'EXPERIENTIAL', 'RECORDED LECTURE', 'QUESTION BASED DISCUSSION', 'CA-1', 'CA-2', 'CA-3', 'CA-4'].map(m => `<option>${E(m)}`).join('')}</datalist>
    <datalist id="dims"></datalist><datalist id="kinds"><option>Text Book<option>Reference Book<option>Reading</datalist>`;
  marks();
  wireSpy();
}
let spy = null;
function wireSpy() {
  if (spy) spy.disconnect();
  if (!('IntersectionObserver' in window)) return;
  spy = new IntersectionObserver(entries => {
    const vis = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (!vis) return;
    const id = vis.target.id;
    document.querySelectorAll('#tl-nav a').forEach(a => a.classList.toggle('is-active', a.getAttribute('href') === '#' + id));
  }, { rootMargin: '-80px 0px -65% 0px', threshold: 0 });
  document.querySelectorAll('.tl-sec').forEach(s => spy.observe(s));
}
function marks() {
  const bad = new Set(gaps.concat(checks).map(g => g.path).filter(Boolean));
  if (RO) document.querySelectorAll('#tlep input,#tlep select,#tlep textarea').forEach(el => { if (el.tagName === 'SELECT') el.disabled = true; else el.readOnly = true; });
  if (RO) document.querySelectorAll('#tlep [data-co]').forEach(el => { el.disabled = true; });
  document.querySelectorAll('[data-p],[data-box]').forEach(el => { const p = el.dataset.p || el.dataset.box; el.classList.toggle('gap', bad.has(p)); el.classList.toggle('new', !bad.has(p) && fresh.has(p)); });
  document.querySelectorAll('#tlep .why').forEach(el => el.remove());
  if (!RO) for (const c of checks) {
    const el = c.path && document.querySelector(`[data-p="${c.path}"],[data-box="${c.path}"]`);
    if (el) el.insertAdjacentHTML('afterend', `<small class="why">${E(c.text)}</small>`);
    else $('#b-' + c.section).insertAdjacentHTML('beforeend', `<p class="why">${E(c.text)}</p>`);
  }
  $('#dims').innerHTML = D.dimensions.filter(r => r.name).map(r => `<option>${E(r.name)}`).join('');
  const labelOf = Object.fromEntries(F.spec.sections);
  const ok = F.spec.sections.filter(([k]) => !gaps.concat(checks).some(g => g.section === k)).length, all = F.spec.sections.length;
  const navLink = k => {
    const n = gaps.filter(g => g.section === k).length, m = checks.filter(g => g.section === k).length;
    const isOpt = k === 'wks' && !D.wks.length && !n && !m;
    const pill = document.querySelector(`[data-sec-badge="${k}"]`);
    if (pill) {
      pill.className = 'tl-badge ' + (n || m ? 'is-bad' : isOpt ? 'is-opt' : 'is-ok');
      pill.textContent = n ? `${n} left` : m ? `${m} fix` : isOpt ? 'Optional' : 'Done';
    }
    return `<a href="#s-${k}"><span class="tl-dot ${n || m ? 'is-bad' : isOpt ? 'is-opt' : 'is-ok'}" aria-hidden="true"></span><span class="tl-lbl">${E(labelOf[k])}</span><span class="tl-num">${n || m || ''}</span></a>`;
  };
  $('#tl-nav').innerHTML = `<div class="done-bar"><span>${ok} of ${all} parts done</span><span class="score-bar"><i class="ok" style="width:${100 * ok / all}%"></i></span></div>`
    + GROUPS.map(([g, keys]) => `<div class="tl-group"><div class="tl-glabel">${g}</div>${keys.filter(k => labelOf[k]).map(navLink).join('')}</div>`).join('');
}
const left = () => { const n = gaps.length + checks.length; return n ? `${n} still to complete.` : 'Everything needed is filled.'; };
function say(t) { $('#state').textContent = t; }

// ---- saving: by itself, a moment after the last change
function changed() { dirty = true; if (stuck) return; say('Saving…'); clearTimeout(timer); timer = setTimeout(save, 900); }
async function save() {
  clearTimeout(timer);
  if (saving) { await saving; if (!dirty) return !stuck; }
  if (stuck) return false;
  dirty = false;
  saving = (async () => {
    try {
      const r = await call(F.urls.save, { data: D, rev: REV });
      REV = r.rev; points = r.points; gaps = r.gaps; checks = r.checks; marks();
      say('Saved. ' + left());
      return true;
    } catch (e) {
      dirty = true;
      say('Not saved. ' + e.message);
      if (e.status) stuck = e.status === 409 || e.status === 401;
      if (!stuck) timer = setTimeout(save, 8000);
      return false;
    }
  })();
  const ok = await saving; saving = null;
  if (ok && dirty) return save();
  return ok;
}
window.addEventListener('beforeunload', e => { if (dirty || saving) e.preventDefault(); });

document.addEventListener('input', e => {
  const p = e.target.dataset && e.target.dataset.p; if (!p) return;
  put(p, e.target.value); e.target.classList.remove('new');
  const m = p.match(/^cos\.\d+\.po\.(.+)$/); if (m) document.querySelector(`[data-avg="${m[1]}"]`).textContent = avg(m[1]);
  if (/^assessments\.\d+\.(weight|co\.|code|name)|^course\.(ca_max|ue_max)$/.test(p)) {
    const sumEl = $('#assess-sum');
    if (sumEl) sumEl.outerHTML = assessSummary();
    D.assessments.forEach((r, i) => {
      const s = document.querySelector(`[data-cosum="${i}"]`);
      if (!s) return;
      const w = num(r.weight), cs = coSum(r), ok = !w || Math.abs(cs - w) < 0.01;
      s.className = 'co-sum ' + (cs ? (ok ? 'is-ok' : 'is-bad') : 'is-empty');
      s.textContent = (cs || 0) + (w ? '/' + w : '');
    });
  }
  changed();
});
document.addEventListener('change', e => {
  if (e.target.id === 'file') return upload(e.target);
  if (/^modules\.\d+\.title$/.test(e.target.dataset?.p || '')) section('sessions');
});
const TOUCH = { pos: ['pos', 'mapping'], los: ['los', 'activities'], cos: ['cos', 'mapping', 'activities', 'sessions', 'assessments'], modules: ['modules', 'sessions'] };
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'choose') $('#file').click();
  else if (b.id === 'check') review();
  else if (b.dataset.close !== undefined) $('#tl-dlg').close();
  else if (b.id === 'send') send(b);
  else if (b.id === 'first') {
    const order = F.spec.sections.map(s => s[0]), g = gaps.concat(checks).sort((x, y) => order.indexOf(x.section) - order.indexOf(y.section))[0];
    $('#tl-dlg').close();
    const el = g.path && document.querySelector(`[data-p="${g.path}"],[data-box="${g.path}"]`);
    if (el) { el.scrollIntoView({ block: 'center' }); (el.matches('[data-p]') ? el : el.querySelector('button') || el).focus({ preventScroll: true }); } else $('#s-' + g.section).scrollIntoView();
  }
  else if (b.dataset.add) {
    const [k, i] = b.dataset.add.split('.'); D[k].push(ADD[k][i][1]());
    (TOUCH[k] || [k]).forEach(section); changed();
    const last = $('#b-' + k).querySelector('tbody tr:last-child [data-p]'); if (last) last.focus();
  } else if (b.dataset.del) {
    const [k, i] = b.dataset.del.split('.'), r = D[k][i];
    if (Object.entries(r).some(([f, v]) => !['code', 'no', 'session', 'module', 'kind'].includes(f) && (typeof v === 'string' ? v : Object.keys(v).length)) && !confirm(b.getAttribute('aria-label') + '? What is written in it will be lost.')) return;
    D[k].splice(i, 1); fresh.clear();
    if (k === 'pos') D.cos.forEach(c => delete c.po[r.code]);
    if (k === 'cos') { D.assessments.forEach(a => delete a.co[r.code]); D.sessions.concat(D.activities).forEach(s => { s.co = s.co.split(', ').filter(c => c && c !== r.code).join(', '); }); }
    if (k === 'los') D.activities.forEach(s => { s.lo = s.lo.split(', ').filter(c => c && c !== r.code).join(', '); });
    if (k === 'modules') D.sessions.forEach(s => { if (s.module === r.no) s.module = ''; });
    (TOUCH[k] || [k]).forEach(section); changed();
    $(`[data-add^="${k}."]`).focus();
  } else if (b.dataset.co) {
    const [sec, i, k, c] = b.dataset.co.split('.'), s = D[sec][i], on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', on);
    s[k] = s[k].split(', ').filter(x => x && x !== c).concat(on ? [c] : []).sort((x, y) => x.slice(2) - y.slice(2)).join(', '); changed();
  }
});

// ---- upload: fill the empty boxes; never replace what is already there
async function upload(input) {
  const f = input.files[0], m = $('#upmsg'), b = $('#choose'); if (!f) return;
  input.value = ''; b.disabled = true; m.className = 'msg'; m.textContent = `Reading ${f.name}…`;
  try {
    const fd = new FormData(); fd.append('file', f);
    const r = await call(F.urls.read, fd);
    if (r.warning && !confirm(r.warning + '\n\nFill the form from it anyway?')) { m.textContent = 'Nothing was filled.'; return; }
    const n = merge(r.data);
    page(); changed();
    const u = $('#upmsg'); u.className = 'msg ' + (n.kept.length || r.not_found.length ? 'wn' : 'ok');
    u.innerHTML = `<b>${n.filled ? `${n.filled} boxes were filled from ${E(f.name)}.` : `Nothing new was filled from ${E(f.name)}.`}</b> They are shown in blue. Please read them through before you submit.`
      + (r.not_found.length ? `<ul><li>Not found in the document: ${r.not_found.map(E).join(', ')}.</li></ul>` : '')
      + (n.kept.length ? `<ul><li>Already filled here, so left as they were: ${n.kept.map(E).join(', ')}.</li></ul>` : '');
  } catch (e) { m.className = 'msg er'; m.textContent = e.message; } finally { const c = $('#choose'); c.disabled = false; c.focus(); }
}
function merge(n) {
  let filled = 0; const kept = [], hit = p => { fresh.add(p); filled++; };
  for (const [k, v] of Object.entries(n.course)) if (v && !D.course[k]) { D.course[k] = v; hit('course.' + k); }
  const label = Object.fromEntries(F.spec.sections);
  for (const k of ['pos', 'wks', 'los', 'dimensions', 'cos', 'activities', 'modules', 'books', 'sessions', 'assessments']) {
    if (!n[k].length) continue;
    if (['pos', 'wks', 'los'].includes(k)) { // outcomes copied from another course stay; missing codes and texts are added
      n[k].forEach(r => { let i = D[k].findIndex(x => x.code === r.code); if (i < 0) i = D[k].push({ code: r.code, text: '' }) - 1; if (r.text && !D[k][i].text) { D[k][i].text = r.text; hit(`${k}.${i}.text`); } });
      continue;
    }
    const used = D[k].some(r => Object.entries(r).some(([f, v]) => !['code', 'no', 'session', 'module', 'kind', 'co', 'po'].includes(f) && v));
    if (used) {
      kept.push(label[k]);
      if (k === 'cos') D.cos.forEach((c, i) => { const s = n.cos.find(x => x.code === c.code); if (s && !Object.keys(c.po).length) for (const [p, v] of Object.entries(s.po)) { c.po[p] = v; hit(`cos.${i}.po.${p}`); } });
      continue;
    }
    D[k] = n[k];
    D[k].forEach((r, i) => Object.entries(r).forEach(([f, v]) => { if (typeof v === 'object') Object.keys(v).forEach(x => hit(`${k}.${i}.${f}.${x}`)); else if (v && !['code', 'no'].includes(f)) hit(`${k}.${i}.${f}`); }));
  }
  return { filled, kept };
}

// ---- check and submit
async function review() {
  const b = $('#check'); b.disabled = true;
  const ok = await save(); b.disabled = false;
  if (!ok) return;
  const list = (title, items) => items.length ? `<h3>${title}</h3>${F.spec.sections.map(([k, label]) => { const m = items.filter(g => g.section === k); return m.length ? `<p><b>${E(label)}</b></p><ul>${m.slice(0, 5).map(g => `<li>${E(g.text)}</li>`).join('')}${m.length > 5 ? `<li>and ${m.length - 5} more</li>` : ''}</ul>` : ''; }).join('')}` : '';
  const n = gaps.length + checks.length;
  $('#tl-dlg').innerHTML = `<h2 id="dt">${n ? `It cannot be submitted yet: ${n} to complete` : 'Submit this TLEP to the Office?'}</h2>
    <p>${n ? 'The boxes are marked on the form.' : 'Everything needed is filled. You can still edit it until the Office approves it.'}</p>
    ${list('Not filled', gaps)}${list('To correct', checks)}
    ${!n && points.length ? `<h3>The checklist will mark ${points.length === 1 ? 'this point' : `these ${points.length} points`}</h3><p>You can submit, but the Office may send it back for ${points.length === 1 ? 'it' : 'them'}.</p><ul>${points.map(p => `<li>${E(p)}</li>`).join('')}</ul>` : ''}
    <div class="msg er" id="dmsg" role="alert"></div>
    <div class="acts">${n ? '<button class="btn" type="button" id="first">Go to the first one</button>' : '<button class="btn" type="button" id="send">Submit</button>'}<button class="btn btn-ghost" type="button" data-close>Go on filling</button></div>`;
  $('#tl-dlg').showModal();
}
async function send(b) {
  b.disabled = true; b.textContent = 'Checking the 53 points…'; $('#dmsg').textContent = '';
  try { location.href = (await call(F.urls.submit, { rev: REV })).next; }
  catch (e) { $('#dmsg').textContent = e.message; b.disabled = false; b.textContent = 'Submit'; }
}

page();
say(RO ? left() : F.saved);
})();
