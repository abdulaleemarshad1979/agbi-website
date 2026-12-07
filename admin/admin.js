// Admin panel: login, then one scrolling page: Home, Registered, Programs (with a Google-Forms-style builder).
// What actually protects the data is the database rules in supabase/schema.sql, not this file.
(() => {
  const view = document.getElementById('view');
  const header = document.querySelector('.nav');
  const db = connect({ storageKey: 'agbi-admin' });
  const arrow = html`<svg><use href="#i-arrow"/></svg>`;
  const TYPES = { short: 'Short answer', paragraph: 'Paragraph', choice: 'Multiple choice', checkboxes: 'Checkboxes', dropdown: 'Dropdown', number: 'Number', date: 'Date' };
  const hasOptions = t => ['choice', 'checkboxes', 'dropdown'].includes(t);
  const byId = id => document.getElementById(id);

  let programs = [], rows = [], visible = [];
  let filter = '', query = '';          // Registered table
  let editing = '', dirty = false;      // program open in the builder

  const show = h => {
    window.ScrollTrigger?.getAll().forEach(t => t.kill());
    render(view, h);
    toTop();
    animate(view);
  };
  const fill = (id, h) => { const el = byId(id); render(el, h); animate(el); };
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const countOf = p => p.registrations?.[0]?.count ?? 0;
  const status = p => !p.published ? html`<span class="tag draft">Draft</span>`
    : isOpen(p) ? html`<span class="tag">Open</span>` : html`<span class="tag closed">Closed</span>`;
  const when = p => [day(p.starts_on) || 'No date yet', p.venue].filter(Boolean).join(' · ');
  const stat = (icon, n, label) => html`<li><svg><use href="#i-${icon}"/></svg><div><b><span class="count" data-to="${n}">${n}</span></b>${label}</div></li>`;
  const titleOf = id => programs.find(p => p.id === id)?.title;
  const text = v => [v].flat().join(', ');
  const keepEdits = () => dirty && !confirm('Discard your unsaved changes in the program form?');

  // ---------- login ----------
  function login(message = '') {
    dirty = false; header.hidden = true;
    show(html`<section class="screen adm login">
      <form class="panel" id="login" data-reveal>
        <img src="/assets/logo.svg" alt="Aditya University">
        <h2>AGBI Admin</h2>
        <label>Email<input name="email" type="email" autocomplete="username" required></label>
        <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
        <button class="btn solid" type="submit">Sign in ${arrow}</button>
        <p class="muted" id="loginNote" role="status">${message}</p>
      </form></section>`);
    const form = byId('login');
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const note = byId('loginNote');
      note.textContent = 'Signing in…';
      const { error } = await db.auth.signInWithPassword({ email: form.email.value, password: form.password.value });
      if (error) { note.textContent = 'Wrong email or password.'; return; }
      await enter();
    });
  }

  async function enter() {
    const { data, error } = await db.rpc('is_admin');
    if (error || data !== true) {
      await db.auth.signOut();
      login(error ? 'Could not check your access. Try again.' : 'This account is not an admin.');
      return;
    }
    header.hidden = false;
    page();
  }

  // ---------- the page ----------
  async function page() {
    filter = query = '';
    show(html`
    <section class="screen adm" id="home">
      <div class="head"><h2 class="big" data-split>Welcome <em>back</em></h2>
        <a class="btn solid magnetic" href="#editor" data-new>New program ${arrow}</a></div>
      <p class="muted" id="loadNote" role="status">Loading…</p>
      <ul class="stats glass" id="homeStats" data-reveal></ul>
      <h2>Events</h2>
      <ul class="rows" id="events"></ul>
    </section>

    <section class="screen adm" id="registered">
      <h2 class="big" data-split>Registered <em>Students</em></h2>
      <ul class="stats glass" id="regStats" data-reveal></ul>
      <div class="panel bars" id="bars" data-reveal></div>
      <div class="tools">
        <select id="which" aria-label="Program"></select>
        <input id="search" type="search" placeholder="Search name, email or phone" aria-label="Search">
        <button class="btn solid" id="csv" type="button">Download CSV ${arrow}</button>
      </div>
      <p class="muted" id="showing" role="status"></p>
      <div class="table"><table>
        <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Program</th><th>Registered on</th><th>Answers</th></tr></thead>
        <tbody id="people"></tbody>
      </table></div>
    </section>

    <section class="screen adm" id="programs">
      <h2 class="big" data-split>Your <em>Programs</em></h2>
      <p class="muted" id="listNote" role="status"></p>
      <ul class="rows" id="list"></ul>
      <div class="editor" id="editor"></div>
    </section>`);
    builder();
    await refresh();
    const target = location.hash.length > 1 && byId(location.hash.slice(1));
    if (target) goTo(target);
  }

  async function refresh() {
    try {
      programs = ok(await db.from('programs').select('*, registrations(count)').order('created_at', { ascending: false }));
      const all = [];
      // The database returns at most 1000 rows per request.
      // shortcut: loads and draws every row at once, add paging if this reaches several thousand.
      for (let from = 0; ; from += 1000) {
        const part = ok(await db.from('registrations').select('*').order('created_at', { ascending: false }).range(from, from + 999));
        all.push(...part);
        if (part.length < 1000) break;
      }
      rows = all;
      draw();
      byId('loadNote').textContent = '';
    } catch (error) {
      const note = byId('loadNote');
      if (note) note.textContent = 'Could not load your data: ' + error.message;
    }
  }

  function draw() {
    const max = Math.max(1, ...programs.map(countOf));
    if (!programs.some(p => p.id === filter)) filter = '';

    fill('homeStats', html`
      ${stat('users', rows.length, 'Registered')}
      ${stat('doc', programs.length, 'Events')}
      ${stat('rocket', programs.filter(p => p.published && isOpen(p)).length, 'Open for registration')}
      ${stat('gear', programs.filter(p => !p.published).length, 'Drafts')}`);
    fill('events', html`${programs.map(p => html`
      <li class="panel row-item" data-reveal>
        <div><h3>${p.title}</h3><span class="muted">${when(p)}</span> ${status(p)}</div>
        <span class="big-num">${countOf(p)}<small>registered</small></span>
        <button type="button" class="btn line" data-show="${p.id}">View students</button>
      </li>`)}${programs.length ? '' : html`<li>No events yet. Create your first program below.</li>`}`);

    fill('regStats', html`
      ${stat('users', rows.length, 'Total registrations')}
      ${stat('chart', programs.filter(countOf).length, 'Programs with registrations')}`);
    render(byId('bars'), html`<h3>By program</h3>
      ${programs.map(p => html`<button type="button" data-show="${p.id}"><span>${p.title}</span><i><b style="width:${countOf(p) / max * 100}%"></b></i><span>${countOf(p)}</span></button>`)}
      ${programs.length ? '' : 'No programs yet.'}`);
    render(byId('which'), html`<option value="">All programs</option>${programs.map(p => html`<option value="${p.id}">${p.title}</option>`)}`);
    byId('which').value = filter;

    fill('list', html`${programs.map(p => html`
      <li class="panel row-item" data-reveal data-id="${p.id}">
        <div><h3>${p.title}</h3><span class="muted">${when(p)} · ${countOf(p)} registered</span> ${status(p)}</div>
        <div class="act">
          <button type="button" class="btn line" data-do="edit">Edit</button>
          <button type="button" class="btn line" data-do="toggle">${p.published ? 'Unpublish' : 'Publish'}</button>
          ${p.published ? html`<a class="btn line" href="/register.html?id=${p.id}" target="_blank" rel="noopener">View on site</a>` : ''}
          <button type="button" class="btn line" data-do="delete">Delete</button>
        </div>
      </li>`)}`);
    people();
  }

  function people() {
    visible = rows.filter(r => (!filter || r.program_id === filter) && `${r.name} ${r.email} ${r.phone}`.toLowerCase().includes(query));
    byId('showing').textContent = `Showing ${visible.length} of ${rows.length}`;
    render(byId('people'), html`${visible.map(r => html`<tr>
        <td>${r.name}</td><td><a href="mailto:${r.email}">${r.email}</a></td><td>${r.phone}</td>
        <td>${titleOf(r.program_id)}</td><td>${day(r.created_at)}</td>
        <td>${r.answers.length ? html`<details><summary>View (${r.answers.length})</summary><dl>${r.answers.map(a => html`<dt>${a.label}</dt><dd>${text(a.value)}</dd>`)}</dl></details>` : '—'}</td>
      </tr>`)}${visible.length ? '' : html`<tr><td colspan="6">No registrations to show.</td></tr>`}`);
    window.ScrollTrigger?.refresh();
  }

  function download() {
    const labels = [...new Set(visible.flatMap(r => r.answers.map(a => a.label)))];
    const table = [['Name', 'Email', 'Phone', 'Program', 'Registered on', ...labels],
      ...visible.map(r => [r.name, r.email, r.phone, titleOf(r.program_id), day(r.created_at),
        ...labels.map(l => text(r.answers.find(a => a.label === l)?.value ?? ''))])];
    // Leading = + - @ would run as a formula in Excel. Phone numbers get an invisible tab, anything else a '.
    const safe = s => (/^\+[\d ()-]+$/.test(s) ? '\t' + s : s.replace(/^[=+\-@\t\r]/, "'$&"));
    const cell = v => `"${safe(String(v ?? '')).replace(/"/g, '""')}"`;
    const blob = new Blob(['﻿' + table.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'registrations.csv' });
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // Publish / unpublish / delete / edit from the program list.
  async function manage(button) {
    const p = programs.find(x => x.id === button.closest('li').dataset.id);
    const action = button.dataset.do;
    if (action === 'edit') {
      if (keepEdits()) return;
      builder(p);
      goTo(byId('editor'));
      return;
    }
    if (action === 'delete') {
      if (countOf(p)) return alert(`"${p.title}" has ${countOf(p)} registration${countOf(p) === 1 ? '' : 's'}, so it can't be deleted. Unpublish it to hide it from the website.`);
      if (!confirm(`Delete "${p.title}"? This cannot be undone.`)) return;
    }
    if (editing === p.id && keepEdits()) return;
    button.disabled = true;
    const table = db.from('programs');
    const { error } = action === 'delete'
      ? await table.delete().eq('id', p.id)
      : await table.update({ published: !p.published }).eq('id', p.id);
    if (error) alert('That did not work: ' + error.message);
    await refresh();
    if (editing === p.id) builder(programs.find(x => x.id === p.id));
  }

  // ---------- program builder ----------
  // Phone photos are huge; shrink before upload.
  async function upload(file) {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: img.width * k, height: img.height * k });
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(done => c.toBlob(done, 'image/jpeg', .85));
    const path = `${crypto.randomUUID()}.jpg`;
    // shortcut: replaced images stay in storage, clean up if the free quota gets tight.
    ok(await db.storage.from('posters').upload(path, blob, { contentType: 'image/jpeg' }));
    return db.storage.from('posters').getPublicUrl(path).data.publicUrl;
  }

  const blank = type => ({
    id: crypto.randomUUID(), type, label: '',
    ...(type === 'text' ? { help: '' } : type === 'image' ? { url: '' } : { required: false, options: [] })
  });

  function card(f, i, all) {
    const body = f.type === 'text'
      ? html`<input data-key="label" value="${f.label}" placeholder="Section title" maxlength="200" aria-label="Section title">
             <textarea data-key="help" rows="3" placeholder="Description" maxlength="2000" aria-label="Description" data-lenis-prevent>${f.help}</textarea>`
      : f.type === 'image'
      ? html`${f.url ? html`<img class="thumb" src="${f.url}" alt="">` : ''}
             <input type="file" accept="image/*" aria-label="Choose image">
             <input data-key="label" value="${f.label}" placeholder="Caption (optional)" maxlength="200" aria-label="Caption">`
      : html`<div class="qhead">
               <input data-key="label" value="${f.label}" placeholder="Question" maxlength="200" aria-label="Question">
               <select data-key="type" aria-label="Answer type">${Object.entries(TYPES).map(([k, v]) => html`<option value="${k}" ${k === f.type ? 'selected' : ''}>${v}</option>`)}</select>
             </div>
             ${hasOptions(f.type) ? html`${f.options.map((o, n) => html`<div class="opt">
                 <input data-opt="${n}" value="${o}" placeholder="Option ${n + 1}" maxlength="200" aria-label="Option ${n + 1}">
                 <button type="button" class="icon" data-act="unopt" data-n="${n}" aria-label="Remove option">✕</button></div>`)}
               <div><button type="button" class="icon" data-act="opt">+ Add option</button></div>` : ''}`;
    return html`<div class="panel" data-i="${i}">${body}
      <div class="qfoot">
        <button type="button" class="icon" data-act="up" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="icon" data-act="down" aria-label="Move down" ${i === all.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="icon" data-act="copy">Duplicate</button>
        <button type="button" class="icon" data-act="remove">Delete</button>
        ${'required' in f ? html`<label><input type="checkbox" data-key="required" ${f.required ? 'checked' : ''}> Required</label>` : ''}
      </div></div>`;
  }

  // Always on the page: blank for a new program, or filled with the one being edited.
  function builder(source) {
    const p = structuredClone(source || { title: '', description: '', starts_on: null, closes_on: null, venue: '', cover_url: null, fields: [], published: false });
    const id = p.id;
    editing = id || '';
    dirty = false;

    fill('editor', html`<div>
      <div class="head"><h2 data-split>${id ? 'Edit' : 'Add a'} <em>Program</em></h2>
        ${id ? html`<button type="button" class="icon" id="cancel">Cancel editing</button>` : ''}</div>
      <div class="panel" data-reveal>
        <input class="title" name="title" value="${p.title}" placeholder="Program title" maxlength="200" aria-label="Program title">
        <textarea name="description" rows="4" placeholder="Describe the program" maxlength="5000" aria-label="Description" data-lenis-prevent>${p.description}</textarea>
        <div class="two">
          <label>Program date<input type="date" name="starts_on" value="${p.starts_on}"></label>
          <label>Last date to register<input type="date" name="closes_on" value="${p.closes_on}"></label>
          <label>Venue<input name="venue" value="${p.venue}" maxlength="200"></label>
        </div>
        <label>Poster image<input type="file" accept="image/*"></label>
        <div id="coverBox"></div>
      </div>
      <div class="panel" data-reveal><b>Every registration asks for</b><span class="muted">Full name · Email · Phone (always required)</span></div>
      <div class="rows" id="fields"></div>
      <div class="addbar">
        <button type="button" class="btn line" data-add="short">+ Question</button>
        <button type="button" class="btn line" data-add="text">+ Title &amp; text</button>
        <button type="button" class="btn line" data-add="image">+ Image</button>
      </div>
      <p class="muted" id="saveNote" role="status"></p>
      <div class="savebar">
        <button type="button" class="btn line" data-save="draft">${p.published ? 'Unpublish' : 'Save draft'}</button>
        <button type="button" class="btn solid magnetic" data-save="publish">${p.published ? 'Save changes' : 'Publish'} ${arrow}</button>
      </div>
    </div>`);

    const form = byId('editor').firstElementChild; // replaced on every call, so its listeners go with it
    const box = byId('fields');
    const note = byId('saveNote');
    const drawCover = () => render(byId('coverBox'), p.cover_url
      ? html`<img class="thumb" src="${p.cover_url}" alt="Poster"> <button type="button" class="icon" id="uncover">Remove poster</button>` : html``);
    const drawFields = fresh => {
      render(box, html`${p.fields.map(card)}`);
      window.ScrollTrigger?.refresh();
      if (fresh !== undefined && window.gsap && document.documentElement.classList.contains('js')) {
        gsap.from(box.children[fresh], { y: 40, opacity: 0, rotationX: -18, transformPerspective: 1100, duration: .9, ease: 'expo.out' });
      }
    };
    drawCover();
    drawFields();

    form.addEventListener('input', e => {
      const t = e.target;
      if (t.type === 'file') return;
      dirty = true;
      const el = t.closest('#fields [data-i]');
      if (!el) { if (t.name) p[t.name] = t.value || (t.type === 'date' ? null : ''); return; }
      const f = p.fields[el.dataset.i];
      if (t.dataset.opt !== undefined) f.options[t.dataset.opt] = t.value;
      else if (t.dataset.key === 'required') f.required = t.checked;
      else if (t.dataset.key) {
        f[t.dataset.key] = t.value;
        if (t.dataset.key === 'type') {
          if (hasOptions(f.type) && !f.options.length) f.options = ['Option 1'];
          drawFields();
        }
      }
    });

    form.addEventListener('change', async e => {
      const t = e.target;
      if (t.type !== 'file' || !t.files[0]) return;
      const el = t.closest('#fields [data-i]');
      const f = el && p.fields[el.dataset.i];
      note.textContent = 'Uploading image…';
      try {
        const url = await upload(t.files[0]);
        dirty = true;
        if (f) { f.url = url; drawFields(); } else { p.cover_url = url; drawCover(); }
        note.textContent = '';
      } catch (error) {
        note.textContent = 'Image upload failed: ' + error.message;
      }
    });

    form.addEventListener('click', async e => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.id === 'cancel') { if (!keepEdits()) builder(); return; }
      if (t.id === 'uncover') { p.cover_url = null; dirty = true; drawCover(); return; }
      if (t.dataset.add) { p.fields.push(blank(t.dataset.add)); dirty = true; drawFields(p.fields.length - 1); return; }
      if (t.dataset.act) {
        const i = +t.closest('[data-i]').dataset.i, f = p.fields[i], a = t.dataset.act;
        let fresh;
        if (a === 'opt') f.options.push(`Option ${f.options.length + 1}`);
        if (a === 'unopt') f.options.splice(t.dataset.n, 1);
        if (a === 'up' || a === 'down') { const j = i + (a === 'up' ? -1 : 1); [p.fields[i], p.fields[j]] = [p.fields[j], f]; fresh = j; }
        if (a === 'copy') { p.fields.splice(i + 1, 0, { ...structuredClone(f), id: crypto.randomUUID() }); fresh = i + 1; }
        if (a === 'remove') p.fields.splice(i, 1);
        dirty = true;
        drawFields(fresh);
        return;
      }
      if (!t.dataset.save) return;

      const publish = t.dataset.save === 'publish';
      for (const f of p.fields) {
        f.label = f.label.trim();
        if (f.options) f.options = hasOptions(f.type) ? [...new Set(f.options.map(o => o.trim()).filter(Boolean))] : [];
      }
      drawFields();
      const bad = !p.title.trim() ? 'Give the program a title.'
        : p.fields.some(f => !['text', 'image'].includes(f.type) && !f.label) ? 'Every question needs its text.'
        : p.fields.some(f => hasOptions(f.type) && !f.options.length) ? 'Choice questions need at least one option.'
        : '';
      if (bad) { note.textContent = bad; return; }

      t.disabled = true; note.textContent = 'Saving…';
      const { title, description, starts_on, closes_on, venue, cover_url, fields } = p;
      const row = { title: title.trim(), description, starts_on, closes_on, venue, cover_url, fields, published: publish };
      const { error } = id
        ? await db.from('programs').update(row).eq('id', id)
        : await db.from('programs').insert(row);
      t.disabled = false;
      if (error) { note.textContent = 'Could not save: ' + error.message; return; }
      builder();
      await refresh();
      byId('listNote').textContent = publish ? `“${row.title}” is saved and live on the website.` : `“${row.title}” is saved as a draft.`;
      goTo(byId('programs'));
    });
  }

  // ---------- controls outside the builder ----------
  view.addEventListener('click', e => {
    const t = e.target.closest('[data-show],[data-do],[data-new],#csv');
    if (!t) return;
    if (t.id === 'csv') download();
    else if (t.dataset.do) manage(t);
    else if (t.dataset.show) {
      filter = byId('which').value = t.dataset.show;
      people();
      goTo(byId('registered'));
    } else if (editing && !keepEdits()) builder(); // "New program" while editing another one
  });
  view.addEventListener('change', e => { if (e.target.id === 'which') { filter = e.target.value; people(); } });
  view.addEventListener('input', e => { if (e.target.id === 'search') { query = e.target.value.trim().toLowerCase(); people(); } });
  addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
  byId('signout').addEventListener('click', async () => {
    if (keepEdits()) return;
    await db.auth.signOut();
    login();
  });

  if (!db) {
    show(html`<section class="screen adm login"><div class="panel"><img src="/assets/logo.svg" alt="Aditya University">
      <h2>Connect Supabase</h2><p>Add your project URL and anon key to <b>config.js</b>, then reload. Steps are in README.md.</p></div></section>`);
    return;
  }
  db.auth.getSession().then(({ data }) => (data.session ? enter() : login()));
})();
