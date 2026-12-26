import { LEVELS, findDoubles, money, showDate, toCsv, toMailto, totals, writeEmail } from './lib/core.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children.filter((c) => c !== null && c !== '')); return e; };
const plural = (n, one) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;
const FIELDS = ['name', 'company'], me = () => Object.fromEntries(FIELDS.map((f) => [f, $(f).value.trim()])), PAGE = 50;
let result = null, fine = new Set(), shown = PAGE;

function say(text, bad = false) { $('status').textContent = text; $('status').className = bad ? 'bad' : ''; }

function card(g) {
  const cells = (tag, list) => make('tr', {}, ...list.map((t) => make(tag, { textContent: t })));
  const table = make('div', { className: 'scroll' }, make('table', {}, make('thead', {}, cells('th', ['Date', 'Vendor', 'Invoice', 'Payment', 'Row'])), make('tbody', {}, ...g.items.map((x) => cells('td', [showDate(x.date) || '–', x.vendor, x.invoice || '–', x.payment || '–', String(x.rows[0])])))));
  const toggle = make('button', { type: 'button', textContent: fine.has(g) ? 'Count it again' : 'This one is fine' }), box = make('article', { className: fine.has(g) ? 'card off' : 'card' });
  toggle.addEventListener('click', () => { if (!fine.delete(g)) fine.add(g); const next = card(g); box.replaceWith(next); next.querySelector('.buttons button').focus(); sums(); });
  const write = make('details', {}, make('summary', { textContent: 'Write to the vendor' }));
  write.addEventListener('toggle', () => {
    if (write.children.length > 1) return;
    const email = writeEmail(g, me()), body = make('textarea', { value: email.body, ariaLabel: 'Message' }), open = make('a', { textContent: 'Open in my email', href: toMailto(email) }), copy = make('button', { type: 'button', textContent: 'Copy' });
    body.addEventListener('input', () => { open.href = toMailto({ ...email, body: body.value }); });
    copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(body.value); copy.textContent = 'Copied'; } catch { body.select(); copy.textContent = 'Press copy on your keyboard'; } setTimeout(() => { copy.textContent = 'Copy'; }, 2000); });
    write.append(body, make('div', { className: 'buttons' }, open, copy));
  });
  box.append(make('div', {}, make('h2', { textContent: g.vendor }), make('p', { className: 'amount', textContent: money(g.amount, g.currency) }), make('p', { className: 'dim', textContent: g.reason }), g.returned ? make('p', { className: 'good', textContent: `Already refunded, see row ${g.returned.row}.` }) : null), make('div', {}, table, make('div', { className: 'buttons' }, toggle), g.returned ? null : write));
  return box;
}

function sums() {
  const list = totals(result.groups.filter((g) => !fine.has(g))).filter((t) => t.extra), look = result.groups.filter((g) => g.level === 'look' && !fine.has(g)).length;
  $('total').textContent = list.length ? `${list.map((t) => money(t.extra, t.currency)).join(' + ')} possibly paid twice` : look ? 'Nothing certain, a few to check' : 'No bill looks paid twice';
}

function show() {
  sums();
  $('counts').replaceChildren(...[`${plural(result.payments, 'payment')} to ${plural(result.vendors, 'vendor')} checked`, !result.hasInvoices && 'No invoice numbers in this file, so only vendors, amounts and dates were compared', result.voided && `${result.voided} voided or canceled left out`].filter(Boolean).map((s) => make('li', { textContent: s })));
  const parts = []; let level = '';
  for (const g of result.groups.slice(0, shown)) {
    if (g.level !== level) { level = g.level; parts.push(make('h2', { className: 'level', textContent: LEVELS[level] }), make('p', { textContent: level === 'look' ? 'These are often fine, so they are not in the total.' : level === 'likely' ? 'Something is written differently. Compare the two invoices.' : 'Check if one was a replacement for a lost check.' })); }
    parts.push(card(g));
  }
  if (result.groups.length > shown) { const more = make('button', { type: 'button', textContent: `Show ${Math.min(PAGE, result.groups.length - shown)} more of ${result.groups.length}` }); more.addEventListener('click', () => { shown += PAGE; show(); }); parts.push(more); }
  $('list').replaceChildren(...parts);
  $('save').hidden = !result.groups.length;
  $('skippedBox').hidden = !result.skipped.length;
  $('skippedCount').textContent = `Could not read ${plural(result.skipped.length, 'row')}`;
  $('skipped').replaceChildren(...result.skipped.slice(0, 200).map((s) => make('li', { textContent: `Row ${s.row}, ${s.what}: ${s.why}` })));
  $('result').hidden = false;
}

function open(text, note) {
  try {
    if (text.startsWith('PK')) throw new Error('This is an Excel file. Open it and save it as CSV, then try again.');
    result = findDoubles(text); fine = new Set(); shown = PAGE;
    say(''); $('note').textContent = note; show();
  } catch (error) { $('result').hidden = true; say(error.message, true); }
}
const use = async (file) => open(await file.text(), file.name);

$('file').addEventListener('change', () => { if ($('file').files[0]) use($('file').files[0]); $('file').value = ''; });
$('drop').addEventListener('dragover', (e) => { e.preventDefault(); $('drop').classList.add('over'); });
$('drop').addEventListener('dragleave', () => $('drop').classList.remove('over'));
$('drop').addEventListener('drop', (e) => { e.preventDefault(); $('drop').classList.remove('over'); if (e.dataTransfer.files[0]) use(e.dataTransfer.files[0]); });
for (const type of ['dragover', 'drop']) addEventListener(type, (e) => e.preventDefault());
for (const f of FIELDS) $(f).addEventListener('change', () => { if (result) show(); });
$('save').addEventListener('click', () => { const url = URL.createObjectURL(new Blob([toCsv(result.groups.filter((g) => !fine.has(g)))], { type: 'text/csv' })), a = make('a', { href: url, download: 'paid-twice.csv' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000); });

// Start with a sample, so the page shows what it does.
const sample = await fetch('bills.csv').then((r) => (r.ok ? r.text() : '')).catch(() => '');
if (sample && !result) open(sample, 'A sample. Choose your own file above.');
