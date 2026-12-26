import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { findDoubles, invoiceKey, parseMoney, toCsv, toMailto, vendorKey, writeEmail } from '../src/core.js';

const path = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url)), sample = readFileSync(path('examples/bills.csv'), 'utf8');
const HEAD = 'Date,Vendor,Invoice number,Amount,Check number';
const find = (...rows) => findDoubles([HEAD, ...rows].join('\n')), levels = (...rows) => find(...rows).groups.map((g) => g.level).join();
const run = (...args) => new Promise((ok) => { execFile(process.execPath, [path('bin/paid-twice.js'), ...args], (e, out, err) => ok({ code: e?.code ?? 0, out, err })); });

test('the sample shows each kind once, and the total leaves out the refund', () => {
  const r = findDoubles(sample);
  assert.deepEqual(r.groups.map((g) => [g.level, g.vendor, g.extra]), [['sure', 'Summit Paper & Packaging', 2390.75], ['sure', 'Northgate Fleet Service', 0], ['likely', 'Lakeside Electric Supply', 1846.2], ['likely', 'Delgado Plumbing, LLC', 985], ['look', 'Ridgeway Security', 540]]);
  assert.deepEqual([r.totals[0].extra, r.totals[0].look, r.voided], [5221.95, 540, 1]);
});

test('names and numbers are compared by what they mean', () => {
  for (const name of ['ACME', 'Acme, Inc.', 'The Acme Co., LLC', 'acme  corp']) assert.equal(vendorKey(name), 'acme');
  for (const no of ['1042', '#1042', 'INV-01042', 'Invoice 1042', 'inv 1042']) assert.equal(invoiceKey(no), '1042');
  assert.equal(invoiceKey('RENT'), '');
  assert.equal(levels('2026-01-02,Acme Inc,INV-0104,50,1', '2026-03-02,ACME,104,50.00,2'), 'sure');
  assert.deepEqual(['$1,234.50', '(1,234.50)', '1.234,50', '-5', '5-', 'n/a'].map(parseMoney), [1234.5, -1234.5, 1234.5, -5, -5, NaN]);
});

test('typos are found, but two numbers in a row are two bills', () => {
  const pair = (a, b) => levels(`2026-01-02,Acme,${a},50,1`, `2026-01-20,Acme,${b},50,2`);
  assert.deepEqual([pair('10482', '10842'), pair('10482', '1048'), pair('88O14', '88014'), pair('55231', '55231-DUP')], ['likely', 'look', 'likely', 'likely']);
  assert.equal(pair('104482', '10482'), 'likely');
  assert.deepEqual([pair('10482', '10483'), pair('10482', '20931'), pair('41', '42')], ['', '', '']);
  assert.deepEqual([pair('1689', '1698'), pair('7730', '7730B')], ['look', 'look']);
});

test('one bill under two vendor names', () => {
  const pair = (a, b, no = 'DP-5521') => levels(`2026-01-02,${a},${no},985,1`, `2026-01-20,${b},${no},985,2`);
  assert.equal(pair('Delgado Plumbing LLC', 'Delgado Plumbing & Heating'), 'likely');
  assert.equal(pair('Delgado Plumbing', 'Delgdo Plumbing'), 'likely');
  assert.equal(pair('Delgado Plumbing', 'Oak Dental', '77123'), 'look');
  assert.equal(pair('Delgado Plumbing', 'Oak Dental', '083126'), ''); // a date, not a number
});

test('normal payments are left alone', () => {
  const months = (no, amount = () => 900) => [1, 2, 3, 4].map((m) => `2026-0${m}-01,Harbor Point,${no(m)},${amount(m)},${m}`);
  assert.equal(levels(...months(() => 'RENT')), '');
  assert.equal(levels(...months((m) => `10${m}0`)), '');
  assert.equal(levels(...months(() => 'ACCT 556677', (m) => (m < 3 ? 80 : 95 + m))), ''); // an account number
  assert.equal(levels(...months(() => 'ACCT 556677')), 'look');
  assert.equal(levels('2026-01-02,Acme,104,50,1', '2026-01-02,Acme,104,70,1', '2026-01-02,Acme,104,50,1', '2026-01-05,Bo,9,5,2'), ''); // one invoice on several budget lines
});

test('the same invoice twice on one payment, and three times', () => {
  assert.match(find('2026-01-02,Acme,104,50,7', '2026-01-02,Acme,104,50,7').groups[0].reason, /twice on one payment/);
  const [g] = find('2026-01-02,Acme,104,50,7', '2026-01-02,Acme,104,50,8', '2026-01-09,Acme,104,50,9').groups;
  assert.deepEqual([g.level, g.extra], ['sure', 100]);
});

test('files as programs write them', () => {
  const grouped = 'Transaction List by Vendor\n"January 1, 2026"\n\nDate,Transaction type,Num,Amount\nAcme Inc,,,\n01/02/2026,Bill,104,50.00\n01/09/2026,Bill Payment (Check),2201,-50.00\n02/02/2026,Bill,104,50.00\n02/09/2026,Bill Payment (Check),2202,-50.00\nTotal for Acme Inc,,,0.00\nBo,,,\n01/02/2026,Bill,1,20.00\n';
  assert.deepEqual(findDoubles(grouped).groups.map((g) => [g.level, g.vendor, g.items[0].rows[0]]), [['sure', 'Acme Inc', 6]]);
  const bank = 'Posted Date;Payee;Reference;Withdrawal\n31.01.2026;Müller GmbH;R-7781;-1.250,00\n14.02.2026;Muller;R7781;-1.250,00\n15.02.2026;Bo;;-9,00\n';
  assert.deepEqual(findDoubles(bank).groups.map((g) => [g.level, g.extra]), [['sure', 1250]]);
  const checks = 'Bill Payment List\n\nDate,Num,Vendor,Amount\n2026-01-02,1041,Acme,50\n2026-01-03,1042,Acme,50\n2026-01-03,1043,Bo,5\n';
  assert.deepEqual(findDoubles(checks).groups.map((g) => [g.level, g.items[0].payment]), [['look', '1041']]);
  assert.equal(findDoubles('VendorName,InvoiceNumber,Line_Amount,CheckDate\nAcme,104,50,2026-01-02\nAcme,104,50,2026-02-02').groups.length, 1);
});

test('payments without a date still work', () => {
  const r = findDoubles('Vendor,Invoice,Amount\nAcme,104,50\nAcme,104,50\nBo,7,5');
  assert.deepEqual([r.groups.length, r.groups[0].level], [1, 'sure']);
  assert.ok(writeEmail(r.groups[0]).body.includes('- $50.00, invoice 104') && toCsv(r.groups).includes('Acme,104,50.00,USD,,'));
});

test('clear messages when a file cannot be used', () => {
  assert.throws(() => findDoubles(''), /No column with the amount/);
  assert.throws(() => findDoubles('Vendor,Amount\nAcme,5'), /invoice number or a date/);
  assert.throws(() => findDoubles('Date,Amount\n2026-01-02,5'), /column with the vendor/);
  assert.throws(() => findDoubles(`${HEAD}\n2026-01-02,"Acme,1,5,1`), /never closed/);
  const r = find('2026-01-02,Acme,1,abc,1', '2026-01-02,,2,5,1', '2026-01-02,Bo,3,5,1');
  assert.deepEqual(r.skipped.map((s) => s.row), [2, 3]);
});

test('the email and the spreadsheet', () => {
  const r = findDoubles(sample), mail = writeEmail(r.groups[0], { name: 'Ana Ruiz', company: 'Ruiz Roofing' });
  assert.equal(mail.subject, 'Did we pay invoice 88014 twice?');
  assert.match(mail.body, /Sep 11, 2026, \$2,390\.75, invoice 88014, payment 2210[\s\S]*refund the extra \$2,390\.75[\s\S]*Ana Ruiz\nRuiz Roofing$/);
  assert.ok(toMailto(mail).startsWith('mailto:?subject=Did%20we'));
  const csv = toCsv(find('2026-01-02,"=HYPERLINK(""x"")",104,50,1', '2026-01-09,"=HYPERLINK(""x"")",104,50,2').groups);
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`)); // Excel shows it as text and does not run it
  assert.equal(toCsv(r.groups).trim().split('\r\n').length, 11);
});

test('40,000 payments take a moment, not minutes', () => {
  const rows = Array.from({ length: 40000 }, (_, i) => `2026-0${1 + (i % 9)}-1${i % 10},Vendor ${i % 900},${100000 + i * 7},${(i % 500) + 0.5},${i}`), start = performance.now();
  find(...rows);
  find(...Array.from({ length: 300 }, (_, i) => `2026-01-02,Vendor ${i % 2},${'1-'.repeat(400)}${'26/'.repeat(400)},50,${i}`)); // very long numbers
  assert.ok(performance.now() - start < 8000, `${performance.now() - start} ms`);
});

test('the command: text, JSON, saving and clear mistakes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'paid-')), out = join(dir, 'out.csv'), example = path('examples/bills.csv');
  const [plain, json, saved, none, help] = await Promise.all([run(example), run(example, '--json', '--sure'), run(example, '--save', out), run('nope.csv'), run()]);
  assert.match(plain.out, /Almost certain[\s\S]*Already refunded, see row 16[\s\S]*Possibly paid twice: \$5,221\.95/);
  assert.equal(JSON.parse(json.out).groups.length, 4);
  assert.match(saved.out, /Saved/);
  assert.match(readFileSync(out, 'utf8'), /Summit Paper & Packaging,88014/);
  assert.match((await run(example, '--save', out)).err, /already exists/);
  assert.deepEqual([plain.code, none.code, help.code], [0, 1, 2]);
  assert.match(none.err, /File not found/);
  rmSync(dir, { recursive: true });
});
