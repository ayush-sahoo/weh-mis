# What is loaded, and how much to trust it

The portfolio history was backfilled from WEH's Q1 and Q2 FY27 MIS packs by
`scripts/backfill.ts`. This records where each company's figures came from and
which ones need reading with care.

Every period also carries this on the row itself, in `mis_periods.notes` —
source workbook, sheet, and how units were read. The review queue shows it. This
file is the summary; the row is the record.

**As of 3 December 2026: 339 months across 18 companies, 333 approved.**

---

## Per company

| Company | Months | Range | Source |
|---|---|---|---|
| Jar | 42 | Apr 2023 – Sept 2026 | `Jar MIS September- 26.xlsx` |
| Apps for Bharat | 50 | Aug 2022 – Sept 2026 | `Sri Mandir - MIS Jan 25.xlsx` (40), plus two PDFs (10) |
| Animall | 39 | Apr 2023 – Jun 2026 | `Animall MIS June 2026.xlsx` |
| Flent | 31 | Mar 2024 – Sept 2026 | `Monthly_PnL_Simple_Formula_Linked.xlsm` |
| MasterChow | 30 | Apr 2024 – Sept 2026 | `Masterchow MIS (to Sep 26) - copy.xlsx` |
| Magma | 24 | Apr 2024 – Mar 2026 | `Magma Databook (till date).xlsx` |
| Knot | 20 | Mar 2025 – Oct 2026 | `KNOT MIS - FY27 (1).xlsx` |
| Mitigata | 18 | Apr 2025 – Sept 2026 | `Mitigata MIS YTD Sep_26 FY27.xlsx` |
| SustVest | 18 | Apr 2025 – Sept 2026 | Two PDFs — **allocated, see below** |
| Noto | 15 | Apr 2025 – Jun 2026 | `Noto Jun26 MIS-CC.xlsx` |
| Praan | 13 | Jun 2025 – Jun 2026 | `Praan_Data_Pack_Bloomtree.xlsx` — **all 13 flagged, see below** |
| Segmind | 10 | Jan 2026 – Oct 2026 | Three investor-update PDFs |
| Unbox Robotics | 7 | Apr 2026 – Oct 2026 | `Updated_Unbox_Consol_MIS_Oct 26.xlsx` |
| Hectar | 6 | Apr 2026 – Sept 2026 | `Hectar_MIS (Apr-26 to Sep-26).xlsx` |
| Infinity Box | 6 | Apr 2026 – Sept 2026 | `Infinitybox_Cumulative_MIS_Apr-Sep_2026.xlsx` |
| SVG (Propel) | 6 | Apr 2026 – Sept 2026 | `SVG_MIS_FY2026-27_AprSep.xlsx` |
| Game Theory | 3 | Apr 2026 – Jun 2026 | `GT Profit and Loss Quarter1.xlsx` |
| Fragaria | 1 | Jun 2026 | `160726_June MIS - Budget vs Actuals.xlsx` |
| Hastin Energy | 0 | — | **Nothing loaded, see below** |

Every company's months are strictly consecutive — no gaps and no duplicates,
checked across all 339 periods. That matters because month-on-month growth is
only computed between adjacent months, so a gap would silently blank a column
rather than produce a wrong number.

---

## Figures that are not what they look like

### SustVest — months are quarters divided by three

SustVest reports quarterly. WEH asked for each quarter spread evenly across its
three months so the company sits alongside monthly reporters in charts and
comparisons.

**All 18 of its months are therefore allocations, not filings.** Each one is a
quarter ÷ 3. Every period says so in its notes, in capitals, and carries a
confidence of 0.4 so nobody later reads them as filed monthly figures. Fifteen
months come from the October 2026 WEH call deck, which gives a full cost
breakdown in rupees; Q1 FY26 comes from the FY25-26 investor update, which gives
revenue and EBTDA only in lakhs with no cost breakdown.

Do not quote a SustVest month as a monthly figure. Its quarters are real; its
months are arithmetic.

### Apps for Bharat — gross revenue, by instruction

The two PDF sources report revenue on a gross basis while the main workbook
reports net. WEH chose to load the PDF months as **gross** revenue rather than
estimate a net figure. The two sources agree exactly on their overlapping
months, and the gross-to-net ratio holds between 0.85 and 0.87 across the
workbook period, so the series is consistent — but the last ten months are a
gross series stitched onto a net one.

Its five most recent months (May–Sept 2026) are gross-only and remain
**unapproved** for that reason.

### Praan — the source spreadsheet does not add up

In `Praan_Data_Pack_Bloomtree.xlsx`, Total Expenses does not equal the sum of
its own components. The extraction is faithful to the document; the document is
internally inconsistent.

All 13 months carry a review flag in their notes. One (Jun 2025) is still
unapproved. Treat Praan's cost breakdown as indicative and its totals as the
stated ones.

### Hastin Energy — nothing to load

Its only figure in the pack is forward-looking: *"expect to close this FY with a
revenue of INR 2.8–3.0 crores"*. A projection is not an actual, so nothing was
loaded. The company exists in the portal with no months, which is the honest
state.

---

## How units and currencies were handled

- **Scale.** Each sheet's own header was used — "INR Crore", "₹ in Lakhs", or
  absolute. The model reports the scale it detected separately from the figures,
  and every reading was checked by hand against the source for at least one
  month per company.
- **Currency.** For the companies reporting in dollars, conversion uses the
  rates their own sheets state, applied from the month each rate takes effect
  (₹85 before January 2026, ₹90 from January 2026), so a stored figure still
  traces back to the document rather than to a rate looked up later.
- **Fiscal year.** April start, Indian convention. Sheets that label columns
  "Apr, May, …" with the year stated once were resolved by run order, and no two
  columns were allowed to produce the same month.

### Restatements

Some decks restate earlier months. Segmind's October deck restates July–September
and its September deck restates June. The loader works oldest-to-newest and
upserts, so the most recent statement of a month wins — which is what a
restatement means. Where a chart gave a rounded revenue for a month whose exact
cost breakdown came from elsewhere, that month's chart figures were dropped
rather than mixed, so no month pairs a rounded revenue with an exact cost.

---

## Verification done

Extraction quality was checked against the sources by hand, not by trusting
confidence scores:

- **Jar** — June 2026 revenue ties exactly to ₹49.859 Cr in the workbook
- **Unbox Robotics** — sheet is headed "INR Crore"; the revenue spikes are real,
  not a scale misread
- **Fragaria** — costs sum exactly to the stated EBITDA, after correcting a
  double-count where farm labour appeared in both `salaries` and `cogs`
- **Segmind** — every July–October figure matched the October deck's table
- **Apps for Bharat** — the two PDFs agree exactly on overlapping months
- **All 339 periods** — swept for gaps and duplicates; none found

---

## Re-running it

When the next quarter's pack arrives, re-run the backfill rather than
re-deriving any of this:

```bash
node scripts/backfill.js extract jobs.json outdir creds.json [slug]
```

```bash
node scripts/backfill.js load jobs.json outdir creds.json [slug]
```

Two things it deliberately does not do. It holds no service-role key — it signs
in as a WEH member and works through row-level security exactly as the app does,
with credentials read from a JSON file kept outside the repository. And
everything it writes lands as `needs_review`: approving is a human step in the
portal, never the script's job.

Note that re-loading a month resets it to `needs_review` even if it was
previously approved, because the upsert carries that status. That is intended —
a restated month deserves another look — but it means a reload of old months
needs re-approving afterwards.
