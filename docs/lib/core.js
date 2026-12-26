// Reads a list of paid bills and finds the ones that look paid twice. Runs in Node and in the browser. No network.

const COLUMNS = {
  payment: ['payment number', 'payment no', 'payment #', 'payment id', 'check number', 'check no', 'check #', 'check', 'cheque number', 'cheque no', 'payment reference', 'payment ref', 'eft number', 'transaction id', 'transaction number', 'voucher number', 'voucher'],
  vendor: ['vendor', 'vendor name', 'vendor full name', 'supplier', 'supplier name', 'payee', 'payee name', 'payee vendor name', 'vendor legal name', 'vendor name 1', 'vendor/payee', 'paid to', 'contact', 'contact name', 'company', 'company name', 'name', 'merchant', 'description'],
  invoice: ['invoice number', 'invoice no', 'invoice #', 'vendor invoice number', 'supplier invoice number', 'vendor invoice', 'bill number', 'bill no', 'bill #', 'inv num', 'inv no', 'inv #', 'invoice num', 'invoice', 'invoice id', 'bill', 'reference number', 'ref number', 'ref no', 'ref #', 'reference', 'ref', 'num', 'number', 'no', 'doc number', 'document number'],
  amount: ['amount paid', 'paid amount', 'payment amount', 'check amount', 'total paid', 'paid', 'amount', 'invoice amount', 'bill amount', 'gross amount', 'net amount', 'total amount', 'total', 'invoice total', 'debit', 'withdrawal'],
  date: ['payment date', 'date paid', 'paid date', 'paid on', 'check date', 'transaction date', 'date', 'posted date', 'posting date', 'invoice date', 'bill date'],
  status: ['status', 'payment status', 'bill status', 'invoice status', 'check status', 'state'],
  type: ['transaction type', 'type', 'document type', 'payment type'],
  currency: ['currency', 'currency code'],
};
const words = (s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}#]+/gu, '');

export function parseCsv(text) {
  text = text.replace(/^\ufeff/, '');
  const first = text.split('\n', 15).join('\n'), count = (c) => first.split(c).length;
  const mark = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === mark) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  if (quoted) throw new Error('A quote (") in this file is never closed. Export the file again.');
  return rows;
}

/** Finds the row with the column names. Reports often have a title and dates above it. */
function findColumns(rows) {
  let best = { score: 0 };
  rows.slice(0, 30).forEach((row, at) => {
    if (row.filter(Boolean).length < 2) return;
    const heads = row.map(words), found = {};
    for (const [field, names] of Object.entries(COLUMNS)) {
      for (const name of names) { const i = heads.indexOf(words(name)); if (i >= 0 && !Object.values(found).includes(i)) { found[field] = i; break; } }
    }
    if (found.amount === undefined) { const i = heads.findIndex((h, k) => /amount$/.test(h) && !/tax|discount|budget|balance/.test(h) && !Object.values(found).includes(k)); if (i >= 0) found.amount = i; }
    const score = Object.keys(found).length;
    if (score > best.score) best = { score, at, found, heads };
  });
  const { found = {}, heads = [], at = 0 } = best;
  if (found.amount === undefined) throw new Error('No column with the amount was found. The first row needs names such as Vendor, Invoice number, Amount and Date.');
  if (found.invoice === undefined && found.date === undefined) throw new Error('The file needs an invoice number or a date for each payment. Add a column named "Invoice number" or "Date".');
  // In a list of payments, "Num" is the check number and not the vendor's invoice number.
  if (/^(?:num|number|no|ref|refno|reference)$/.test(heads[found.invoice] ?? '') && found.payment === undefined && /payment|check|cheque/i.test(rows.slice(0, at).flat().join(' '))) { found.payment = found.invoice; delete found.invoice; }
  return { at, found };
}

export function parseMoney(value) {
  let s = String(value ?? '').trim();
  const negative = /^\(.*\)$/.test(s) || /^[^\d]*[-\u2212]|-$/.test(s);
  s = s.replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return NaN;
  if (/,\d{1,2}$/.test(s) && !/\.\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,50
  const n = Number(s.replace(/,/g, ''));
  return negative ? -n : n;
}

const DAY = 86400000, MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const day = (y, m, d) => { const t = Date.UTC(y, m - 1, d), x = new Date(t); return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? t : NaN; };
export function parseDate(value, dayFirst = false) {
  const s = String(value ?? '').trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return day(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/);
  if (m) return day(+m[3] < 100 ? 2000 + +m[3] : +m[3], dayFirst ? +m[2] : +m[1], dayFirst ? +m[1] : +m[2]);
  m = s.match(/^(\d{1,2})[ -]([a-z]{3})[a-z]*\.?[ ,-]+(\d{4})/i) || s.match(/^([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/i);
  if (!m) return NaN;
  const named = /\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]], month = MONTHS.indexOf(named[0].toLowerCase());
  return month < 0 ? NaN : day(+m[3], month + 1, +named[1]);
}
const isDayFirst = (values) => { const pairs = values.map((v) => String(v ?? '').match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/)).filter(Boolean); return pairs.some((p) => +p[1] > 12) && !pairs.some((p) => +p[2] > 12); };

const SYMBOLS = { $: 'USD', '£': 'GBP', '€': 'EUR' };
export const money = (n, currency = 'USD') => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n);
export const showDate = (t) => (Number.isNaN(t) ? '' : new Date(t).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }));

/** "The Acme Co., Inc." and "ACME" are the same vendor. */
export function vendorKey(name) {
  const plain = String(name).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/['’.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return plain.replace(/\b(?:incorporated|inc|llc|ltd|limited|corp|corporation|co|company|plc|gmbh|lp|llp|pllc|pc|the)\b/g, ' ').replace(/\s+/g, ' ').trim() || plain;
}
/** "INV-01042", "#1042" and "1042" are the same number. Text without a digit, such as "RENT", is not a number. */
export function invoiceKey(value) {
  const s = String(value).toUpperCase().replace(/[^\p{L}\p{N}]+/gu, '').replace(/^(?:INVOICE|INV|BILL|NO|NUM)+(?=\d)/, '').replace(/^0+/, '');
  return /\d/.test(s) ? s : '';
}

/** "08/31/26", "OCT_2026" and "070126-063027" name a day or a period. Two different bills can share one. */
const isPeriod = (value) => String(value).toUpperCase().slice(0, 60).replace(/JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC/g, ' ')
  .replace(/(?<!\d)(?:\d{1,2}[-/.]\d{1,2}[-/.](?:20)?\d\d|(?:0?[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:20)?[1-3]\d|20[1-3]\d(?:0[1-9]|1[0-2])?(?:[0-3]\d)?|(?:0?[1-9]|1[0-2])[-/.](?:20)?[1-3]\d)(?!\d)/g, '').replace(/\D/g, '').length < 3;

function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(last[j] + 1, next[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); last = next; }
  return last[b.length];
}
function similarNames(a, b) {
  const x = a.replace(/ /g, ''), y = b.replace(/ /g, ''), [s, l] = x.length < y.length ? [x, y] : [y, x];
  if (s.length >= 4 && l.startsWith(s)) return true;
  if (s.length >= 7 && distance(s, l, 2) <= 2) return true;
  const p = a.split(' '), q = new Set(b.split(' '));
  return p[0].length >= 4 && q.has(p[0]) && p.filter((w) => q.has(w)).length * 2 >= Math.min(p.length, q.size);
}
const LOOKALIKE = { O: '0', Q: '0', I: '1', L: '1', S: '5', B: '8', Z: '2' }, lookalike = (s) => s.replace(/[OQILSBZ]/g, (c) => LOOKALIKE[c]);
/** How one invoice number could have become the other, and how sure that is. Two numbers in a row, such as 1041 and 1042, are not a typo. */
function typo(a, b) {
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (s.length < 4) return null;
  if (lookalike(s) === lookalike(l)) return ['likely', 'A letter and a digit that look alike were mixed up'];
  if (s.length === l.length) { let i = 0; while (s[i] === l[i]) i++; return s[i] === l[i + 1] && s[i + 1] === l[i] && s.slice(i + 2) === l.slice(i + 2) ? [i + 2 < s.length ? 'likely' : 'look', 'Two digits are swapped'] : null; } // 1689 and 1698 can also be two real bills
  if (l.startsWith(s) && /^(?:[A-Z]{1,4}|\d)$/.test(l.slice(s.length))) return [/DUP|COPY|REV/.test(l.slice(s.length)) ? 'likely' : 'look', `“${l.slice(s.length)}” was added to the end of the number`];
  if (l.length - s.length !== 1 || s.length < 5) return null;
  let i = 0; while (s[i] === l[i]) i++;
  return s.slice(i) === l.slice(i + 1) ? ['likely', 'One digit is missing'] : null;
}

export const LEVELS = { sure: 'Almost certain', likely: 'Likely', look: 'Worth a look' };
const GONE = /^(?:void(?:ed)?|cancell?ed|stop(?:ped)?(?: payment)?|reversed|returned|failed|rejected|deleted|draft|declined)\b/i;
const kindOf = (type) => (/credit card/i.test(type) ? 'spend' : /credit|refund|revers/i.test(type) ? 'credit' : /\b(?:bill )?p(?:ay)?me?n?t\b/i.test(type) ? 'payment' : /^(?:bill|invoice)/i.test(type) ? 'bill' : 'spend');
const bucket = (list, key) => { const map = new Map(); for (const x of list) { const k = key(x); if (k) (map.get(k) || map.set(k, []).get(k)).push(x); } return map; };
const days = (a, b) => Math.abs(a.date - b.date) / DAY, by = (a, b) => (a.date || 0) - (b.date || 0) || a.rows[0] - b.rows[0];

/** Reads the file into one entry per bill and payment. */
export function readPayments(text) {
  const rows = parseCsv(text), { at, found } = findColumns(rows), skipped = [], list = [];
  const get = (row, field) => (found[field] === undefined ? '' : row[found[field]] ?? '').trim();
  const body = rows.slice(at + 1), dayFirst = isDayFirst(body.map((r) => get(r, 'date')));
  const keys = new Map(), keyOf = (v) => { if (!keys.has(v)) keys.set(v, vendorKey(v)); return keys.get(v); };
  let group = '', voided = 0;
  body.forEach((row, i) => {
    const line = at + i + 2, filled = row.filter(Boolean);
    if (!filled.length || /^(?:grand )?total\b/i.test(filled[0]) || /^total\b/i.test(get(row, 'vendor'))) return;
    if (filled.length === 1 && row[0] && Number.isNaN(parseMoney(get(row, 'amount')))) { group = row[0]; return; } // a vendor name above its bills
    const vendor = get(row, 'vendor') || (found.vendor === undefined || group ? group : ''), amount = parseMoney(get(row, 'amount')), type = get(row, 'type');
    if (GONE.test(get(row, 'status')) || /\bvoid/i.test(type)) { voided++; return; }
    if (Number.isNaN(amount)) { if (get(row, 'amount') || vendor) skipped.push({ row: line, what: vendor || filled.slice(0, 2).join(', '), why: get(row, 'amount') ? `The amount "${get(row, 'amount')}" is not a number.` : 'There is no amount.' }); return; }
    if (!amount) return;
    if (!vendor) { skipped.push({ row: line, what: money(amount), why: 'There is no vendor name.' }); return; }
    const kind = kindOf(type), code = get(row, 'currency').toUpperCase(), number = get(row, 'invoice'), isPayment = kind === 'payment' && found.payment === undefined;
    list.push({ rows: [line], vendor, vendorKey: keyOf(vendor), invoice: isPayment ? '' : number, invoiceKey: isPayment ? '' : invoiceKey(number), payment: isPayment ? number : get(row, 'payment'), amount, date: parseDate(get(row, 'date'), dayFirst), kind,
      currency: /^[A-Z]{3}$/.test(code) ? code : SYMBOLS[get(row, 'amount').match(/[$£€]/)?.[0]] || 'USD' });
  });
  if (!list.length) throw new Error(found.vendor === undefined && skipped.length ? 'No column with the vendor was found. The first row needs names such as Vendor, Invoice number, Amount and Date.' : 'No payments were found in this file.');
  // Some programs write money going out as a negative number.
  const plain = list.filter((x) => x.kind === 'spend' || x.kind === 'bill'), flip = plain.filter((x) => x.amount < 0).length * 2 > plain.length;
  for (const x of list) {
    if (x.kind === 'payment') x.amount = Math.abs(x.amount); else if (x.kind === 'credit') x.amount = -Math.abs(x.amount); else if (flip) x.amount = -x.amount;
  }
  return { list: joinLines(list), rows: list.length, voided, skipped, hasInvoices: list.some((x) => x.invoiceKey) };
}

/** Some exports have one row per budget line. Rows of one invoice on one payment (or one day) are added up, if the file splits invoices at all. */
function joinLines(list) {
  const groups = bucket(list, (x) => x.invoiceKey && (x.payment || x.date) && [x.vendorKey, x.invoiceKey, x.payment || x.date, x.kind, x.currency].join('|'));
  if (![...groups.values()].some((g) => g.some((x) => x.amount !== g[0].amount))) return list;
  const drop = new Set();
  for (const [first, ...more] of groups.values()) for (const x of more) { first.amount += x.amount; first.rows.push(...x.rows); drop.add(x); }
  return list.filter((x) => !drop.has(x)).map((x) => ({ ...x, amount: Math.round(x.amount * 100) / 100 })).filter((x) => x.amount);
}

/**
 * @returns {{groups: object[], totals: object[], payments: number, vendors: number, regular: number, voided: number, skipped: object[]}}
 * Each group has a level (sure, likely or look), a reason, the payments, and `extra`: the money that may have left twice.
 */
export function findDoubles(text) {
  const { list, rows, voided, skipped, hasInvoices } = readPayments(text), out = list.filter((x) => x.amount > 0), groups = [], used = new Set();
  // A number that comes back on three or more days with changing amounts is the customer's account number, not an invoice.
  for (const g of bucket(out, (x) => x.invoiceKey && `${x.vendorKey}|${x.invoiceKey}`).values()) if (g.length > 2 && new Set(g.map((x) => x.date)).size > 2 && new Set(g.map((x) => x.amount)).size > 1) for (const x of g) x.invoiceKey = '';
  const same = (x) => [x.currency, Math.round(x.amount * 100), x.kind === 'payment' ? 'p' : 'b'].join('|');
  const add = (level, reason, items) => { groups.push({ level, reason, items: [...items].sort(by) }); for (const x of items) used.add(x); };
  let regular = 0;

  for (const mates of bucket(out, (x) => `${same(x)}|${x.vendorKey}`).values()) {
    if (mates.length < 2) continue;
    mates.sort(by);
    const often = new Set(mates.map((x) => x.date || x.rows[0])).size >= 3, numbers = bucket(mates, (x) => x.invoiceKey);
    for (const twins of numbers.values()) {
      if (twins.length < 2) continue;
      const written = new Set(twins.map((x) => x.invoice.toUpperCase())).size > 1, dates = new Set(twins.map((x) => x.date)).size;
      if (twins.length > 2 && dates > 2) add('look', `The same number and amount ${twins.length} times. If ${twins[0].invoice} is your account number and not an invoice, this is normal.`, twins);
      else if (isPeriod(twins[0].invoice)) add('look', 'Same vendor and amount. The invoice number looks like a date, so these may be two bills from the same time.', twins);
      else add('sure', written ? 'Same vendor, amount and invoice number, written in two ways.' : twins.every((x) => x.payment && x.payment === twins[0].payment) ? 'The same invoice is listed twice on one payment.' : 'Same vendor, invoice number and amount.', twins);
    }
    if (often) { regular++; continue; } // rent, subscriptions and other payments that repeat
    const [a, b] = mates;
    if (mates.length !== 2 || used.has(a)) continue;
    const gap = days(a, b), how = a.invoiceKey && b.invoiceKey ? typo(a.invoiceKey, b.invoiceKey) : null;
    if (how && !(gap > 180)) add(how[0], `Same vendor and amount, and almost the same invoice number. ${how[1]}.`, mates);
    else if (!a.invoiceKey !== !b.invoiceKey && gap <= 45) add('look', 'Same vendor and amount, but only one of them has an invoice number.', mates);
    else if (!a.invoiceKey && !b.invoiceKey && gap <= 10) add('look', `Same vendor and amount, ${gap ? `${gap} day${gap === 1 ? '' : 's'} apart` : 'on the same day'}.`, mates);
  }
  for (const mates of bucket(out.filter((x) => x.invoiceKey.length >= 4 && !isPeriod(x.invoice)), (x) => `${same(x)}|${x.invoiceKey}`).values()) {
    const names = bucket(mates, (x) => x.vendorKey);
    if (names.size !== 2 || mates.some((x) => used.has(x))) continue;
    const [a, b] = names.keys(), near = !(days(...[...names.values()].map((v) => v[0])) > 180);
    if (similarNames(a, b)) add('likely', 'The same bill under two spellings of the vendor’s name.', mates);
    else if (near && mates[0].invoiceKey.length >= 5) add('look', 'The same invoice number and amount under two different vendors.', mates);
  }

  // A refund or credit of the same amount means the money came back.
  const credits = list.filter((x) => x.amount < 0);
  for (const g of groups) {
    const back = credits.find((c) => !c.spent && c.currency === g.items[0].currency && Math.abs(c.amount) === g.items[0].amount && g.items.some((x) => x.vendorKey === c.vendorKey) && !(c.date < g.items[0].date));
    if (back) { back.spent = true; g.returned = { row: back.rows[0], date: back.date }; }
    g.vendor = g.items[0].vendor; g.currency = g.items[0].currency; g.amount = g.items[0].amount;
    g.extra = Math.round(g.amount * (g.items.length - 1 - (back ? 1 : 0)) * 100) / 100;
  }
  const order = Object.keys(LEVELS);
  groups.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level) || b.extra - a.extra);
  return { groups, totals: totals(groups), payments: out.length, rows, vendors: new Set(out.map((x) => x.vendorKey)).size, regular, voided, skipped, hasInvoices };
}

/** The money that may have left twice, per currency. "Worth a look" is counted apart, because it is often fine. */
export function totals(groups) {
  const map = new Map();
  for (const g of groups) { const t = map.get(g.currency) || { currency: g.currency, extra: 0, look: 0, count: 0 }; map.set(g.currency, t); if (!g.extra) continue; if (g.level === 'look') t.look += g.extra; else { t.extra += g.extra; t.count++; } }
  return [...map.values()].map((t) => ({ ...t, extra: Math.round(t.extra * 100) / 100, look: Math.round(t.look * 100) / 100 })).sort((a, b) => b.extra - a.extra);
}

const line = (x) => [showDate(x.date), money(x.amount, x.currency), x.invoice && `invoice ${x.invoice}`, x.payment && `payment ${x.payment}`].filter(Boolean).join(', ');
/** A short, polite email that asks the vendor to check. */
export function writeEmail(group, { name = '', company = '' } = {}) {
  const number = group.items.find((x) => x.invoice)?.invoice;
  return {
    subject: number ? `Did we pay invoice ${number} twice?` : `Did we pay ${money(group.amount, group.currency)} twice?`,
    body: [`Hello,`, `We may have paid you twice for the same bill. Our records show:`, group.items.map((x) => `- ${line(x)}`).join('\n'), `Could you check whether you received ${group.items.length === 2 ? 'both payments' : `all ${group.items.length} payments`}? If so, please refund the extra ${money(group.extra || group.amount, group.currency)} or tell me about the credit on our account. If they were for different work, a copy of each invoice would clear it up.`, ['Thank you,', name, company].filter(Boolean).join('\n')].join('\n\n'),
  };
}
export const toMailto = ({ subject, body }) => `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;

/** The findings as a spreadsheet, one row per payment. */
export function toCsv(groups) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?[\d.]+$/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = [['Finding', 'How sure', 'Why', 'Vendor', 'Invoice number', 'Amount', 'Currency', 'Date', 'Payment', 'Row in your file', 'Already refunded']];
  groups.forEach((g, i) => { for (const x of g.items) rows.push([i + 1, LEVELS[g.level], g.reason, x.vendor, x.invoice, x.amount.toFixed(2), x.currency, Number.isNaN(x.date) ? '' : new Date(x.date).toISOString().slice(0, 10), x.payment, x.rows.join(' '), g.returned ? 'yes' : '']); });
  return `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
