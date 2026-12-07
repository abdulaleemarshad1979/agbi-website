// Upcoming programs list and the registration form. No login here.
(async () => {
  // Always visit as an anonymous visitor, whatever is saved in this browser.
  const db = connect({ persistSession: false, autoRefreshToken: false, storageKey: 'agbi-visitor' });
  const events = document.getElementById('events');
  const register = document.getElementById('register');

  if (events) {
    const note = document.getElementById('eventsNote');
    const { data, error } = db
      ? await db.from('programs').select('id,title,description,starts_on,closes_on,venue,cover_url')
          .eq('published', true).or(`starts_on.is.null,starts_on.gte.${today()}`).order('starts_on', { nullsFirst: false })
      : { data: [] };
    note.textContent = error ? 'Could not load programs. Please refresh.' : data.length ? '' : 'New programs will be announced here soon.';
    note.hidden = !note.textContent;
    render(events, html`${(data || []).map(p => html`
      <li data-reveal><article class="glass event" data-tilt>
        ${p.cover_url ? html`<img src="${p.cover_url}" alt="">` : ''}
        <div>
          <h3>${p.title}</h3>
          <span class="meta">${[day(p.starts_on), p.venue].filter(Boolean).join(' · ')}</span>
          <p class="clamp">${p.description}</p>
          ${isOpen(p)
            ? html`<a class="btn solid magnetic" href="register.html?id=${p.id}">Register <svg><use href="#i-arrow"/></svg></a>`
            : html`<span class="closed">Registration closed</span>`}
        </div>
      </article></li>`)}`);
    animate(events);
    // The list loads late and pushes content down, so land on the requested section again.
    if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }

  if (register) {
    const id = new URLSearchParams(location.search).get('id');
    const { data: p } = db && id
      ? await db.from('programs').select('*').eq('id', id).eq('published', true).maybeSingle()
      : {};
    if (!p) {
      render(register, html`<div><h2 class="big">Program not found</h2><p class="lead">It may have been removed or is not open yet.</p>
        <a class="btn solid" href="index.html#programs">See all programs</a></div>`);
      return;
    }
    document.title = `${p.title} – AGBI`;
    render(register, html`
      ${p.cover_url ? html`<img class="cover" src="${p.cover_url}" alt="" data-reveal>` : ''}
      <div>
        <h2 class="big" data-split>${p.title}</h2>
        <p class="meta" data-reveal>${[day(p.starts_on), p.venue, p.closes_on && 'Register by ' + day(p.closes_on)].filter(Boolean).join(' · ')}</p>
        <p class="pre" data-reveal>${p.description}</p>
      </div>
      ${isOpen(p) ? html`
      <form class="glass form" id="signup" data-reveal>
        <label class="q"><span>Full name <i class="req">*</i></span><input name="name" autocomplete="name" maxlength="120" required></label>
        <label class="q"><span>Email <i class="req">*</i></span><input name="email" type="email" autocomplete="email" maxlength="200" required></label>
        <label class="q"><span>Phone <i class="req">*</i></span><input name="phone" type="tel" autocomplete="tel" pattern="[0-9+\\(\\) \\-]{7,20}" title="7 to 20 digits" required></label>
        ${p.fields.map(question)}
        <button class="btn solid" type="submit">Register <svg><use href="#i-arrow"/></svg></button>
        <p id="signupNote" role="status"></p>
      </form>` : html`<p class="closed">Registration for this program is closed.</p>`}`);
    animate(register);

    const form = document.getElementById('signup');
    form?.addEventListener('submit', async e => {
      e.preventDefault();
      const d = new FormData(form), answers = {};
      for (const f of p.fields) {
        const v = f.type === 'checkboxes' ? d.getAll('f_' + f.id) : d.get('f_' + f.id);
        if (v?.length) answers[f.id] = v;
      }
      const button = form.querySelector('[type=submit]'), note = document.getElementById('signupNote');
      button.disabled = true; note.textContent = 'Sending…';
      const { error } = await db.from('registrations')
        .insert({ program_id: p.id, name: d.get('name'), email: d.get('email'), phone: d.get('phone'), answers });
      button.disabled = false;
      if (!error) {
        render(form, html`<h3>You’re registered!</h3><p>Thanks, ${d.get('name')}. Your place for ${p.title} is recorded.</p>
          <a class="btn line" href="index.html#programs">Back to programs</a>`);
        return;
      }
      note.textContent = error.code === '23505' ? 'This email is already registered for this program.'
        : error.code === 'P0001' ? error.message
        : 'Could not register. Please check your details and try again.';
    });
  }

  // One block of the teacher's form.
  function question(f) {
    if (f.type === 'text') return html`<div class="q"><h3>${f.label}</h3><p class="pre">${f.help}</p></div>`;
    if (f.type === 'image') return f.url ? html`<div class="q"><img src="${f.url}" alt="${f.label}">${f.label}</div>` : '';
    const name = 'f_' + f.id, req = f.required ? 'required' : '';
    const title = html`${f.label} ${f.required ? html`<i class="req">*</i>` : ''}`;
    if (f.type === 'choice' || f.type === 'checkboxes') {
      const kind = f.type === 'choice' ? 'radio' : 'checkbox';
      return html`<fieldset class="q"><legend>${title}</legend>${f.options.map(o => html`
        <label><input type="${kind}" name="${name}" value="${o}" ${kind === 'radio' ? req : ''}> ${o}</label>`)}</fieldset>`;
    }
    const control = f.type === 'paragraph' ? html`<textarea name="${name}" rows="4" maxlength="2000" ${req}></textarea>`
      : f.type === 'dropdown' ? html`<select name="${name}" ${req}><option value="">Choose…</option>${f.options.map(o => html`<option>${o}</option>`)}</select>`
      : html`<input name="${name}" type="${{ number: 'number', date: 'date' }[f.type] || 'text'}" maxlength="2000" ${req}>`;
    return html`<label class="q"><span>${title}</span>${control}</label>`;
  }
})();
