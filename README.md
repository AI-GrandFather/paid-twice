# paid-twice

**Find the bills you paid twice.** Drop in your list of payments and see which ones look double, even with a typo in the invoice number or a second spelling of the vendor's name.

**[Check your payments in your browser](https://ai-grandfather.github.io/paid-twice/)** (nothing is uploaded)

[![CI](https://github.com/AI-GrandFather/paid-twice/actions/workflows/ci.yml/badge.svg)](https://github.com/AI-GrandFather/paid-twice/actions/workflows/ci.yml) [![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

![The page shows how much was possibly paid twice, then each pair of payments with the reason](docs/screenshot.png)

Many accounting programs can warn you when the same invoice number is entered twice. They often miss it when somebody types `10842` instead of `10482`, or when the vendor is in the books as both "Delgado Plumbing, LLC" and "Delgado Plumbing & Heating".

## What it finds

| | |
|---|---|
| **Almost certain** | The same vendor, amount and invoice number. `INV-0104`, `#104` and `104` count as the same number |
| **Likely** | Swapped or missing digits, a letter O typed for a zero, or one bill under two spellings of the vendor's name |
| **Worth a look** | The same amount within ten days without invoice numbers, or an extra letter at the end of the number. Often fine, so it isn't in the total |

For each finding you see the payments and the reason, and you can open a short email that asks the vendor to check.

**Left out:** rent and other payments that repeat, account numbers used as invoice numbers, and voided checks. If the money already came back as a credit, it says so.

## Your file

Any CSV with the **vendor**, the **amount**, and the **invoice number** or the **date**. With invoice numbers the results are much better. The columns can be in any order, and reports that list the vendor's name above the bills work too. If your program saves an Excel file, open it and save it as CSV.

## On your computer

With Node.js 20 or newer:

```bash
npx github:AI-GrandFather/paid-twice payments.csv --save findings.csv
```

`--sure` hides the "worth a look" list, and `--json` gives you the results as data.

## Tested on real payments

I ran it on about 200,000 rows of public payment records from five US cities and counties, to remove false alarms. It marked 58 bills as almost certain or likely. In one city, several phone bills had been paid again a month later, with the invoice number written a little differently each time. I can't see from outside which of them were mistakes and which were replaced checks.

I haven't tested an export from every accounting program. If yours isn't read correctly, [send me the first line with the column names](https://github.com/AI-GrandFather/paid-twice/issues/new), without real vendors or amounts.

## Good to know

- Your file is not changed, and the page is not allowed to send your data anywhere.
- A finding is a question, not proof. Compare both invoices before you ask for money back.
- It only sees what is in the file. Export at least a year, because the second payment often comes months later.
- Waiting for money instead? [cashpulse](https://github.com/AI-GrandFather/cashpulse) writes the follow-ups for unpaid invoices.

## Want this checked before every payment run?

I set it up with the program you use, for a fixed price: [atharbuilds.com/cashpulse-ops](https://atharbuilds.com/cashpulse-ops/) or [athar@atharbuilds.com](mailto:athar@atharbuilds.com).

## License

[MIT](LICENSE). Not affiliated with QuickBooks or Xero.
