#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { LEVELS, findDoubles, money, showDate, toCsv } from '../src/core.js';

const HELP = `paid-twice: find the bills you paid twice

  paid-twice <payments.csv>

Takes a list of paid bills from QuickBooks, Xero or any CSV with a vendor, an amount,
and an invoice number or a date. Nothing is uploaded and your file is not changed.

Options
  --save <file.csv>    save the findings for Excel
  --sure               only show what is almost certain or likely
  --json               print the results as JSON
  -h, --help           show this help
  -v, --version        show the version`;

async function main() {
  const { values: opt, positionals: [file, ...rest] } = parseArgs({ allowPositionals: true, options: { save: { type: 'string' }, sure: { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } } });
  if (opt.version) return console.log(JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version);
  if (opt.help || !file) { console.log(HELP); process.exitCode = opt.help ? 0 : 2; return; }
  if (rest.length) throw new Error('Give one file at a time.');
  const text = await readFile(file, 'utf8').catch((e) => { throw new Error(e.code === 'ENOENT' ? `File not found: ${file}` : e.message); });
  if (text.startsWith('PK')) throw new Error('This is an Excel file. Open it and save it as CSV, then try again.');
  const result = findDoubles(text), groups = opt.sure ? result.groups.filter((g) => g.level !== 'look') : result.groups;
  if (opt.save) await writeFile(opt.save, toCsv(groups), { flag: 'wx' }).catch((e) => { throw new Error(e.code === 'EEXIST' ? `${opt.save} already exists. Choose another name.` : e.message); });
  if (opt.json) return console.log(JSON.stringify({ ...result, groups }, null, 2));
  let level = '';
  for (const g of groups) {
    if (g.level !== level) { level = g.level; console.log(`\n${LEVELS[level]}`); }
    console.log(`\n  ${g.vendor}, ${money(g.amount, g.currency)}\n  ${g.reason}${g.returned ? `\n  Already refunded, see row ${g.returned.row}.` : ''}`);
    for (const x of g.items) console.log(`    row ${String(x.rows[0]).padEnd(6)} ${showDate(x.date).padEnd(13)} ${(x.invoice || 'no invoice number').padEnd(20)} ${x.payment ? `payment ${x.payment}` : ''}`.trimEnd());
  }
  console.log('');
  for (const t of result.totals) if (t.extra) console.log(`Possibly paid twice: ${money(t.extra, t.currency)}`);
  if (!result.groups.length) console.log('No bill looks paid twice.');
  console.log(`${result.payments} payments to ${result.vendors} vendors checked.`);
  if (!result.hasInvoices) console.log('There are no invoice numbers in this file, so I could only compare vendors, amounts and dates.');
  if (result.voided) console.log(`${result.voided} voided or canceled left out.`);
  if (result.skipped.length) console.log(`\nCould not read:\n${result.skipped.slice(0, 20).map((s) => `  Row ${s.row}, ${s.what}: ${s.why}`).join('\n')}${result.skipped.length > 20 ? `\n  and ${result.skipped.length - 20} more` : ''}`);
  if (opt.save) console.log(`\nSaved ${opt.save}`);
}

main().catch((error) => { console.error(`paid-twice: ${error.message}`); process.exitCode = 1; });
