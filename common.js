// Shared helpers.

// html`` escapes every value, so database text (names, answers…) can never run as markup.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const html = (parts, ...values) => ({
  __html: parts.reduce((out, part, i) => out + [values[i - 1]].flat().map(v => v?.__html ?? esc(v)).join('') + part)
});
const render = (el, h) => { el.innerHTML = h.__html; };

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); // YYYY-MM-DD
const day = d => (d ? new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const isOpen = p => !(p.closes_on || p.starts_on) || (p.closes_on || p.starts_on) >= today(); // same rule as the database

const connect = auth => (window.SUPABASE_URL && window.supabase
  ? supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth })
  : null);
