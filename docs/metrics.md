# Metrics

Every number in the portal is either **reported** by a company or **derived**
from reported numbers. Reported figures are rows in `mis_metrics`. Derived
figures are columns in a view and are never stored.

That split is the point. Restating one reported input fixes every derived figure
downstream in the same read, and there is no cached copy to go stale. It also
means a derived figure can be redefined by replacing a view, with no data
migration — which is how burn was fixed (see [Burn](#burn) below).

---

## Reported metrics

These come out of the founder's own document. The full catalogue lives in the
`metric_definitions` table, which is also what the extraction JSON schema is
generated from at runtime — so adding a metric is one `INSERT`, not a migration
and not a code change.

| Key | Meaning | Notes |
|---|---|---|
| `revenue_net` | Revenue after discounts and returns | The one metric a month must have before it can be approved |
| `revenue_gross` | Revenue before discounts | Some companies report only this |
| `discounts` | Discounts and returns | |
| `cogs` | Cost of goods sold | Several companies report none at all — see [the CM1 caveat](#the-cm1-caveat) |
| `fulfilment_cost` | Shipping, delivery, warehousing | |
| `packaging_cost` | Packaging | |
| `payment_gateway_cost` | Payment processing | |
| `marketing_spend` | Marketing and customer acquisition | |
| `salaries` | Payroll | |
| `other_opex` | Everything else operating | |
| `ebitda` | The company's own stated EBITDA | **Reported, not derived.** See [EBITDA](#ebitda) |
| `cash_balance` | Closing cash | Only three of nineteen companies report it |
| `headcount` | People | |
| `orders` | Orders in the month | |

Three rules the extraction prompt enforces, because each has burned someone:

1. **Everything is normalised to absolute rupees.** Indian MIS is routinely
   headed "₹ in Lakhs" or "₹ in Cr". Read naively that is wrong by a factor of
   100,000. The model reports the scale it detected in `detected_unit_scale`
   separately, so a reviewer can sanity-check the reading rather than trust it.
2. **Costs are positive.** Documents show them in brackets or with a minus sign;
   the magnitude is stored. Only burn-style figures may legitimately be
   negative.
3. **The model never computes a derived metric**, even where the sheet shows
   one. It returns reported inputs only; everything else is recalculated here.

---

## Derived metrics

All of these are columns in `mis_derived`, computed per company-month.

### Contribution margin

```
CM1 = revenue_net − cogs − fulfilment_cost − packaging_cost − payment_gateway_cost
CM2 = CM1 − marketing_spend
```

Missing cost lines are treated as zero in these two, which is what makes the
CM1 caveat below possible. Both are also expressed as a percentage of
`revenue_net`, and a percentage is only computed when revenue is strictly
positive — a pre-revenue month has no meaningful margin, so it is `null` rather
than zero or infinity.

`gross_margin` is the same idea with COGS alone.

### EBITDA

`ebitda` is **the figure the company states**, carried straight through from
`mis_metrics`. It is deliberately *not* revenue less the cost lines.

The reason: several portfolio companies — Animall, Game Theory, Praan, SVG —
report no COGS whatsoever. A derived operating result would be wrong for them,
while their stated EBITDA is right. It also captures costs the five line items
do not always reach: Jar's stated EBITDA sits ₹1.6 Cr *below* revenue less its
reported lines, so the stated figure is both the more conservative and the more
honest one.

`ebitda_pct` is `100 × ebitda / revenue_net`, again only when revenue is
positive. The portfolio table toggles between the two forms.

### Burn

```
net_burn = −ebitda                              when an EBITDA is reported
         = total_cost − revenue_net             when it is not, and at least
                                                one cost line exists
         = null                                 otherwise
```

Positive is money going out. Negative means the month generated cash, and the UI
shows that as a positive surplus rather than a negative burn, because "how much
did they make" is the question being asked.

**Why it works this way.** It used to be `total_cost − revenue_net` always, with
every missing cost line coalesced to zero. For a company filing only revenue,
EBITDA and cash that returned *minus its own revenue* — the portal reported
Animall generating ₹2.54 Cr in a month it lost ₹1.35 Cr. The third branch above
is the other half of the fix: with nothing to compute burn from, the answer is
"unknown", which is what `null` is for, not "minus the revenue".

The consequence is that for a company reporting EBITDA, burn is exactly that
figure negated. So the portfolio table's burn column shows `burn_3m_avg`
instead — the trailing three-month average — which is genuinely different
information and is the divisor runway uses. Two columns carrying the same number
with opposite signs tell you nothing twice.

Case A and case D in `supabase/tests/derived_metrics.test.sql` are exactly this
bug and its fix.

### Runway

```
runway_months = cash_balance / burn_3m_avg      when burn_3m_avg > 0
              = null                            otherwise
```

The trailing average rather than the latest month, so one unusual month does not
swing it. A company generating cash has a non-positive average and therefore no
runway — there is nothing to run out of — which the UI shows as "Not burning"
rather than a number.

In practice this is blank for most of the portfolio because `cash_balance` is
blank for most of the portfolio.

### Growth

```
revenue_mom = 100 × (revenue_net − prev) / prev
```

Only when the previous row is the *immediately preceding calendar month* and its
revenue was positive. A gap in reporting therefore yields `null`, not growth
measured across the gap — case H in the SQL suite.

`revenue_yoy` is the same against the month twelve months earlier, looked up
directly rather than by row offset, so it is likewise immune to gaps.

### Reporting freshness

`portfolio_latest` compares each company's most recent **approved** month
against last month and labels it:

| Label | Meaning |
|---|---|
| `current` | Up to date — filed last month or this |
| `late` | One month behind |
| `stale` | Two or more months behind |
| `never` | Nothing approved yet |

---

## The views

| View | One row per | What it does |
|---|---|---|
| `mis_wide` | company-month | Pivots tall `mis_metrics` rows into columns |
| `mis_derived` | company-month | Everything above, plus the reported inputs |
| `portfolio_latest` | company | The newest approved month, plus freshness |

All three are `security_invoker = true`. A Postgres view runs as its owner by
default and bypasses row-level security — without this, any founder could read
the entire portfolio through `mis_derived`. This is load-bearing.

**`CREATE OR REPLACE VIEW` can only append columns.** A new column must go last
in the select list, or the replace is rejected and the view has to be dropped
and rebuilt — which cascades to everything depending on it. That is why `ebitda`
and `ebitda_pct` sit at the end of `mis_derived` rather than beside the other
profitability figures.

---

## The CM1 caveat

A company that reports no COGS gets `CM1 = revenue_net`, which renders as
**100%**. That is faithful to what was filed — they really did report no cost of
goods — but it flatters them beside companies that break costs out properly.

There is no fix in code; the figure is correct for the input. The EBITDA column
beside it is the check, and it is why that column was added: Animall shows CM1
100% and EBITDA −53% in the same row, and the second number is the true one.

---

## Reading a figure back to its source

Every reported value carries provenance:

- `mis_metrics.source_quote` — a verbatim snippet from the document
- `mis_metrics.source_page` — the page or sheet it was read from
- `mis_metrics.confidence` — the model's own 0–1 honesty signal; below 0.7 means
  a reviewer should look closely
- `mis_periods.notes` — for backfilled history, which workbook and sheet the
  month came from and how units were read

`docs/data-provenance.md` covers what is actually loaded and which figures are
allocations rather than filings.
