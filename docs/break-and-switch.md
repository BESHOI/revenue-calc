# Interest, payouts, and break & switch calculations

Last updated: 2026-12-27. This is the current calculation reference for the app. Egyptian bank certificate terms and statements remain the source of truth.

## 1. Interest and accrual

### Certificate total interest

Simple interest, no compounding:

```text
total interest = amount × effective rate × term months ÷ 12
```

With variable-rate history, total interest is the sum of the effective rate segments across the certificate term.

### Monthly accrual

For certificates with `monthly`, `quarterly`, `semiannually`, `annually`, or `at_maturity` payout:

```text
monthly accrual = amount × effective rate ÷ 12
```

The monthly amount is prorated by active calendar days in each month. If a certificate starts on Dec 8, December includes only Dec 8–31. Rate changes split the accrual on their effective date.

For `daily` payout certificates:

```text
daily accrual = amount × effective rate ÷ 365
```

### Variable rate changes

Rate changes are stored in `cert_rate_changes` with an effective date (`effective_on`). `certs.rate_bps` remains the initial/base rate. The effective rate on a date is the latest change on or before that date, otherwise the base rate.

Changes are entered through the bulk rate-change dialog: bank, optional current-rate filter, new rate, effective date, and note; matching certificates are shown and a confirmation dialog reports the affected count and warns when existing same-date entries will be replaced. Every calculation uses the same effective-rate segments:

- dashboard accrual and monthly forecast (future days use the latest rate or scheduled future change)
- scheduled payouts and payout reports
- at-maturity total
- break & switch paid/keep/switch values and quote derivation
- certificate lists, filters, and reports

### Dashboard cards

- **Interest this month** — full current calendar month, based on current certificates. Future days use the latest effective rate and any scheduled future rate change.
- **Interest last month** — previous full calendar month.
- **Growth** — compares accrued calendar-month interest, not delayed cash payouts. Payout business-day shifts do not move interest between months.
- Current portfolio snapshot on 2026-12-27: December `15,924.44 EGP`, November `13,812.58 EGP`, October `13,775.00 EGP`.

## 2. Scheduled payouts, rounding, and business days

For periodic payouts:

```text
coupon interest = accrued interest over the payout period
monthly: 1 month   quarterly: 3 months   semiannually: 6 months   annually: 12 months
```

- Payout date is the same day each period from `startedAt`, clamped to month end when the target month is shorter.
- `at_maturity` pays total expected interest on the maturity date.
- `daily` pays `amount × effective rate ÷ 365` per active day.
- **Rounding:** scheduled cash coupons are rounded half-up to piastres per payment. The final coupon of a schedule absorbs the residual so rounded coupons sum to rounded exact term interest; if a negative residual would make the final coupon negative, earlier coupons absorb it so no payout goes below zero. Dashboard accrual keeps exact values and rounds only for display. Received payouts are stored in integer piastres.
- Payouts are scheduled from `banks.payout_date_rule`:
  - `calendar_day` (default): no adjustment.
  - `next_business_day`: Friday, Saturday, and stored CBE bank holidays move to the next business day. NBE is seeded with `next_business_day`.
- The rule applies to dashboard due/upcoming payouts, Activity, and payout reports, including `at_maturity`.
- The import start date uses the statement's value date (not transaction/posting date), then applies the separate `banks.import_start_date_rule`; NBE is also `next_business_day`.

### Bank holiday calendar

`bank_holidays` stores effective CBE closure dates seeded from `data/bank-holidays.json` (currently 2026 closures). Store actual observed dates, including moved public holidays, multi-day Eid closures, and bank-only closures such as the banks' financial year-end. Update the JSON and re-run the seed when CBE announces changes; the calendar is not fetched at runtime.

### Actual payouts

`cert_payouts` stores actual received payouts in piastres with `(certId, dueOn, kind)` uniqueness:

- Activity can mark a scheduled payout received, edit the received amount/date, or remove the record.
- Dashboard payout cards use the actual amount when a matching actual payout exists, otherwise the scheduled rounded amount. The upcoming list excludes payouts already recorded as received.
- Statement import detects interest/maturity credits, suggests a matching scheduled payout by certificate ID when present and otherwise by amount/date within the selected bank, and records only confirmed selections.
- Maturity statement credits include principal: the app records the interest portion (`credit − principal`) when the principal is greater than the credit.
- Accrual/growth cards remain accrual-based; actual payouts affect cash payout views, not accrual.

### Current portfolio payout check

On 2026-12-27:

- Steady monthly coupons: about `16,222.51 EGP/month` after per-coupon rounding.
- Full December 2026 scheduled payouts: `14,902.51 EGP`.
- November 2026 statement credits: `15,863.55 EGP` = `13,775.00` regular November coupons + `2,088.54` delayed October coupons credited Nov 1. The app's shifted rounded schedule now matches `15,863.55 EGP`.

## 3. Break & switch

Assumptions:

- Simple interest, completed full months, same currency.
- New offer term must cover the old certificate's remaining term.
- New offer must meet its minimum amount with the cash received on break.
- Historical paid and future keep interest use effective rate history.

### Redemption policy matching

Policies are stored in `redemption_policies` and seeded from `data/redemption-policies.json`. Matching considers:

- `bankId`
- optional `productPattern` (case-insensitive regex)
- optional `currency`, `termMonths`, `payout`, `rateType`
- optional `effectiveFrom` / `effectiveTo` against the certificate start date
- specificity score, then `priority`, then most recent `asOf`

Supported methods:

Let `I_elapsed` be the accrued interest over completed months from rate history.

- `recalc_rate` — retained interest = `P × redemption rate × elapsed years`
- `rate_cut_pp` — retained interest = `I_elapsed − P × cut × elapsed years`
- `profit_cut_pct` — retained interest = `I_elapsed × (1 − cut)`
- `upfront_fee_pct` — `R = P − fee`; keeping to maturity returns `P`

Except for `upfront_fee_pct`, retained interest is capped to `0..I_elapsed`.

A saved certificate quote (`certs.redemptionRateBps`) overrides the matched policy with confidence `quote`.

### Break cash and comparison

```text
paid interest         = accrued interest over completed months from rate history
                        (0 for at_maturity)
retained interest     = per matched policy or saved redemption rate, capped at elapsed interest
penalty               = max(0, paid interest − retained interest)
cash back R           = P + retained interest − paid interest
keep value            = P + accrued interest from break date to maturity using rate history
switch value          = R × (1 + effective new rate × remaining years)
gain                  = switch value − keep value
break-even new rate   = (keep value ÷ R − 1) ÷ remaining years
```

For tiered new offers, monthly scheduled rates are summed over the remaining months. The effective new rate is the average of those monthly rates.

Decision rule:

- Qualified when `gain >= max(500 EGP, 0.25% × P)` and effective new rate ≥ break-even rate + cushion.
- Cushion: `100 bps` for variable new offers, `50 bps` for fixed/tiered new offers.
- Recommendation requires a non-estimate policy or a saved bank quote.
- Labels: `Switch`, `Estimate`, `Locked`, `Quote needed`. Estimates are shown on the dashboard with an estimate label but are not recommended switches; verify-quote notes stay in details.

### NBE handling

NBE does not publish one global numeric rate. Seeded issue-year estimates for 3Y EGP fixed monthly certificates:

| Issue year | Estimated redemption rate |
| ---------- | ------------------------: |
| 2026       |                     9.25% |
| 2025       |                    10.50% |
| 2024       |                    10.25% |

Unmatched older issues require a quote. User/bank app quotes override estimates. Confirmed app quotes on 2026-12-27:

- 135k at 16%, 10 months: penalty `7,593.75`, cash back `127,406.25`, implied 9.25%.
- 150k at 17.25%, 7 months: penalty `7,000`, cash back `143,000`, implied 9.25%.
- 65k at 17%, 15 months: penalty `5,281.25`, cash back `59,718.75`, implied 10.50%.
- 10k at 21.5%, 24 months at quote time: penalty `2,250`, cash back `7,750`, implied 10.25%.

### Quote derivation

The quote form accepts any one of:

- annual redemption rate
- cash redemption amount
- penalty/settlement deduction

It derives the implied annual redemption rate from completed months:

```text
paid interest = 0 for at_maturity, otherwise accrued interest over completed months from rate history
penalty       = deduction, or P − redemption amount
retained      = paid interest − penalty
implied rate  = retained ÷ (P × elapsed years)
```

The quote date is used to derive that rate; switch comparison still runs as of today.

## 4. Implementation notes

- Tables: `certs` (`redemption_rate_bps`, `redemption_quoted_at`), `cert_rate_changes`, `bank_holidays`, `banks` (`import_start_date_rule`, `payout_date_rule`), `redemption_policies`, `cert_payouts` (`amount_piastres`).
- Shared pure calculations live in `packages/finance` and are used by web and API reports.
- Payout reports in `packages/api/src/features/reports/payouts.ts` use the same shared schedule, rounding, rate history, and holiday logic; each row's rate is the day-weighted effective rate over its payout period.
- Saving a certificate quote clears when bank/certificate terms change.

## 5. Limitations & gaps

- **Holiday calendar maintenance.** CBE announces moved and extra closures during the year; the stored calendar must be updated via seed data and bank-specific closures may lag.
- **Variable rates are entered manually.** There is no automatic CBE/bank rate-change feed.
- **Statement payout matching is heuristic.** Matches by date/amount are suggestions requiring confirmation; unmatched or ambiguous credits are ignored.
- **Bank-specific rounding.** Scheduled coupons round half-up and the final coupon adjusts; daily payout conventions and bank-specific rounding may still differ slightly from statements.
- **Redemption policy coverage is incomplete.** Only seeded products are covered; other products require a bank quote. NBE Rule A/product-specific cases and other NBE products are not fully modeled.
- **Offer matching is heuristic.** Old certificates match offers by bank, currency, term, base rate, payout, and historical period. Unmatched products fall back to quote needed.
- **Tier boundaries use 12-month bins when only `valuesBps` is supplied.** Exact inclusive month bands may differ from bank tables.
- **Simple interest only.** Cumulative compounding, partial breaks, borrowing alternatives, variable stress scenarios, tax/inflation, and in-app notifications are not modeled.

## 6. Sources

- NBE Al Ahly Net redemption method: <https://www.alahlynet.com.eg/images/Method_of_calculating_redemption_amount_of_certificatesdeposits_EN.html>
- NBE Aman terms: <https://www.nbe.com.eg/AssetsManager/801c803d-b4c5-4104-ad11-83b90291e017.pdf>
- Banque Misr redemption sheet: <https://banquemisr.com/-/media/Certificates/CD-Redemption-EN-Amended.pdf>
- CIB floating CD terms: <https://www.cibeg.com/-/media/project/downloads/terms-and-conditions/personal-banking/deposits/floating-cds-terms-and-conditions-eng.pdf>
- CIB upfront CD FAQ: <https://www.cibeg.com/-/media/project/downloads/personal/accounts/upfront-cd-faqs/cib_3y_fixed_upfront_cd_faqs_en.pdf>
- QNB CD terms: <https://www.qnb.com.eg/sites/qnb/qnbegypt/document/en/encdterm>
- AAIB Emerald terms: <https://www.aaib.com/pdfs/emerald-certificate-of-deposit-terms-and-conditions.pdf>
- ADIB schedule of charges: <https://www.adib.eg/media/157794/SOCEnglish2026.pdf>
- Business-day and certificate conventions: `data/bank-holidays.json`, `data/redemption-policies.json`, `data/banks.json`, and official bank statements.
