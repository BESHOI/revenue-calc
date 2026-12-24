# Certificate interest equations

Reference equations for calculating certificate interest and comparing offers.
Amounts are in the certificate currency; rates are annual percentages written as decimals.

## Simple interest

```text
I = P × r × t
```

- `P` = principal
- `r` = annual rate as a decimal, e.g. 18.75% = 0.1875
- `t` = term in years

For a 100,000 EGP certificate at 18.75% for 3 years:

```text
I = 100,000 × 0.1875 × 3 = 56,250 EGP
```

## Day-count formulas

Banks do not all use the same day count. Check the product terms.

Actual/365:

```text
I = P × r × days ÷ 365
```

Actual/360:

```text
I = P × r × days ÷ 360
```

30/360:

```text
I = P × r × days ÷ 360
```

where `days` uses 30-day months and a 360-day year.

Daily accrual under Actual/365:

```text
daily interest = P × r ÷ 365
```

## Periodic payout formulas

For a fixed rate and regular payouts, the interest per payment is:

```text
monthly       I = P × r ÷ 12
quarterly     I = P × r ÷ 4
semiannually  I = P × r ÷ 2
annually      I = P × r
```

These are simple-interest payouts on the original principal. They do not assume
that paid interest is reinvested.

QNB example: 1,000 EGP, 3 years, 17.5% annual rate, monthly payout:

```text
monthly interest = 1,000 × 0.175 ÷ 12 = 14.58 EGP
total interest   = 1,000 × 0.175 × 3 = 525 EGP
```

## At-maturity payout

```text
I = P × r × years
```

The total interest and principal are paid at maturity. No periodic interest is paid.

## Tiered or step-down rates

Use the rate for each year separately:

```text
total interest = P × Σ(rate_i × years_i)
```

Example: 22% year 1, 17.5% year 2, 13% year 3 on 100,000 EGP:

```text
total = 100,000 × (0.22 + 0.175 + 0.13)
      = 100,000 × 0.525
      = 52,500 EGP
```

Annualized rate over the full term:

```text
annualized rate = total interest ÷ (P × total years)
                = 52,500 ÷ (100,000 × 3)
                = 17.5%
```

Do not use the first-year rate as the offer's overall rate. The headline 22% is
only year 1.

## Payment dates

For regular payouts, generate dates from the certificate start date:

```text
payment date = start date + n × interval
```

where `interval` is 1 month for monthly, 3 months for quarterly, 6 months for
semiannually, and 12 months for annually.

If the calculated date is not a business day, apply the bank's business-day rule.
The common convention is **modified following**:

- move to the next business day
- if that moves into the next calendar month, move to the previous business day

NBE states that interest is calculated from the next business day after the
purchase date and is paid on its due date.

## Accrued interest between payments

If interest accrues daily but is paid periodically:

```text
accrued interest = P × r × days since last payment ÷ 365
```

Use the bank's day-count convention (`365`, `360`, or `30/360`).

## Compounding and APY

If interest is reinvested, use compound interest:

```text
A = P × (1 + r ÷ n)^(n × t)
```

- `A` = final amount
- `n` = compounding periods per year
- `t` = years

Effective annual rate / APY:

```text
APY = (1 + r ÷ n)^n − 1
```

Example: 18.75% nominal, compounded monthly:

```text
APY = (1 + 0.1875 ÷ 12)^12 − 1 ≈ 20.44%
```

If payouts are not reinvested, the simple-interest total is the correct cash
return. Do not use APY unless the interest is actually compounded.

## Comparing offers

For the same term, compare total cash interest:

```text
total cash interest = Σ(each interest payment)
```

For different terms, compare annualized total return:

```text
annualized return = total cash interest ÷ (P × total years)
```

For different payout dates and amounts, use XIRR. Treat the purchase as a
negative cash flow, every interest payment as a positive cash flow, and the
principal returned at maturity as a positive cash flow.

XIRR solves for the rate `r` where:

```text
Σ cash_flow_i ÷ (1 + r)^(days_i ÷ 365) = 0
```

## Comparing fixed, variable, and tiered offers

- **Fixed:** use the stated rate for the full term.
- **Tiered:** use every year's rate; report the annualized rate and the full schedule.
- **Variable:** use the current rate only as a scenario. Label it "current, not guaranteed."
- **Islamic certificates:** treat the rate as expected profit, not a guaranteed fixed return.
- **Different terms:** compare annualized return, but also consider liquidity and rate risk.

A reasonable ranking for the same term:

```text
1. annualized total return
2. rate type and risk
3. payout frequency and liquidity
4. minimum amount and breakage terms
```

Do not rank tiered offers by the first-year rate alone. Do not use the median of
tiered rates as the "best rate"; it is not a rate received in any year.

## Real return and inflation

Nominal interest is not the same as purchasing power. Use the Fisher equation:

```text
real rate = (1 + nominal rate) ÷ (1 + inflation rate) − 1
```

The quick approximation is:

```text
real rate ≈ nominal rate − inflation rate
```

For a 17.5% annualized certificate with 12.7% inflation:

```text
real rate = 1.175 ÷ 1.127 − 1 ≈ 4.26%
```

Future purchasing power:

```text
real value = nominal value ÷ (1 + inflation)^years
```

If interest is taxed, use the after-tax nominal rate first:

```text
after-tax nominal = nominal × (1 − tax rate)
real after-tax rate = (1 + after-tax nominal) ÷ (1 + inflation) − 1
```

Egypt urban annual inflation was 13.9% in September 2026 and 12.7% in October
2026 according to CAPMAS data reported by Trading Economics. Inflation is
volatile, so use an expected average over the certificate term, not one month's
print.

Example comparison using 12.7% inflation:

```text
22 / 17.5 / 13 tiered, annualized 17.5% → real ≈ 4.26%
20.5% variable at current rate          → real ≈ 6.92%
18.75% fixed                            → real ≈ 5.37%
```

This shows why the 22% first-year headline can rank below a lower nominal rate
with a better full-term average.

## Worked comparison with real numbers

Assumptions:

- Principal: 100,000 EGP
- Term: 3 years
- Inflation: 12.7% per year
- Simple interest, no reinvestment, before tax

Nominal results:

- 22 / 17.5 / 13 tiered: total interest `52,500 EGP`, annualized `17.5%`
- 20.5% variable at today's rate: total interest `61,500 EGP`, annualized `20.5%`
- 18.75% fixed: total interest `56,250 EGP`, annualized `18.75%`

Real annualized return using `(1 + nominal) ÷ (1 + inflation) − 1`:

- Tiered: `1.175 ÷ 1.127 − 1 ≈ 4.26%`
- Variable: `1.205 ÷ 1.127 − 1 ≈ 6.92%`
- Fixed: `1.1875 ÷ 1.127 − 1 ≈ 5.37%`

Purchasing power after 3 years using `nominal value ÷ (1 + inflation)^3`:

- Tiered: `152,500 ÷ 1.4314 ≈ 106,536 EGP`
- Variable: `161,500 ÷ 1.4314 ≈ 112,824 EGP`
- Fixed: `156,250 ÷ 1.4314 ≈ 109,156 EGP`

Real gain over the original 100,000 EGP:

- Tiered: about `6.5%`
- Variable: about `12.8%`
- Fixed: about `9.2%`

The variable result assumes the 20.5% rate never changes. If it resets lower,
its real return falls. The fixed 18.75% result is contractual. The tiered result
is contractual but has the lowest full-term return of the three.

Monthly payout example for 18.75%:

```text
monthly interest = 100,000 × 0.1875 ÷ 12 = 1,562.50 EGP
```

If the 1,562.50 EGP is not reinvested, total nominal interest over 3 years is
still 56,250 EGP. If it is reinvested at the same rate, use APY instead:

```text
APY = (1 + 0.1875 ÷ 12)^12 − 1 ≈ 20.44%
```

## Fixed vs variable: no single winner

A variable offer cannot be ranked against a fixed offer without a rate forecast.
Use the fixed offer as the break-even benchmark:

```text
break-even average variable rate = fixed total interest ÷ (principal × years)
```

For 100,000 EGP over 3 years:

- Fixed 18.75%: total interest 56,250 EGP
- Variable 20.5% at today's rate: total interest 61,500 EGP
- Break-even average variable rate: 18.75%

So:

- Variable average above 18.75% → variable wins
- Variable average below 18.75% → fixed wins
- Variable average equal to 18.75% → tie

Do not show one overall winner unless the user supplies an expected rate and a
risk cushion. Show **best fixed** and **best variable at current rate** separately.

## Ranking certificates

A practical ranking for the same term:

```text
1. real annualized return after tax and expected inflation
2. rate type and risk (fixed / variable / tiered / Islamic profit)
3. payout frequency and liquidity
4. minimum amount and breakage terms
```

For different terms, compare real annualized return, but also consider that a
longer lock-up carries more inflation and rate risk.

## Current app behavior

The dashboard uses a scheduled-payout model.

- Default payout is monthly until a payout-frequency field is stored per certificate.
- Monthly interest is `principal × annual rate ÷ 12`.
- Payment dates are the certificate start date plus whole months.
- "Today" and "Tomorrow" only include certificates with a scheduled payment on that date.
- "This month" sums payments received since the 1st.
- "Last month" sums payments received in the previous calendar month.
- "Upcoming interest" lists scheduled payments in the next 7 days.
- If no payment is scheduled, the card shows `0`.

The statement parser currently sees monthly interest rows for the imported
certificates, mostly 28–33 days apart. Annual and at-maturity certificates need
an explicit payout frequency so they are not treated as monthly.

## Sources

- [NBE Certificate B](https://www.nbe.com.eg/NBE/E/#/EN/ProductDetails?inParams=%7B%22CategoryID%22%3A%22InvestmentCertificateCatID%22%2C%22ProductID%22%3A%226348%22%7D) — interest starts the next business day after purchase and is paid on its due date.
- [QNB certificate example](https://rates.bebasata.qnb.com.eg/BebasataWeb/interest-fx-rates/investment-rates.html) — 1,000 EGP, 3 years, 14.58 EGP first monthly interest, 525 EGP total.
- [CIB floating CD terms](https://www.cibeg.com/-/media/project/downloads/terms-and-conditions/personal-banking/deposits/floating-cds-terms-and-conditions-eng.pdf) — 30-day month, 360-day year, next working day.
- [Chase: how CD interest is calculated](https://www.chase.com/personal/banking/education/basics/how-is-interest-calculated-on-cds) — `A = P(1 + r/n)^(nt)`.
- [Bankrate CD calculator](https://www.bankrate.com/banking/cds/cd-calculator/) — APY and CD interest comparison.
- [Day count convention](https://en.wikipedia.org/wiki/Day_count_convention) — Actual/365, Actual/360, 30/360.
- [ISDA 30/360 conventions](https://www.isda.org/2008/12/22/30-360-day-count-conventions/) — formal 30/360 definitions.
- [Modified following business day](https://www.investopedia.com/terms/m/modifiedfollowing.asp) — weekend/holiday payment-date adjustment.
- [Investopedia: inflation-adjusted return](https://www.investopedia.com/terms/i/inflation_adjusted_return.asp) — `(1 + return) ÷ (1 + inflation) − 1`.
- [Wall Street Prep: real rate of return](https://www.wallstreetprep.com/knowledge/real-rate-of-return/) — Fisher equation.
- [Trading Economics: Egypt inflation](https://tradingeconomics.com/egypt/inflation-cpi) — 13.9% September 2026, 12.7% October 2026.
- [CAPMAS September 2026 inflation report](https://dailynewsegypt.com/2026/10/10/egypts-annual-urban-inflation-eases-to-13-9-in-september/) — annual urban inflation.

See also [data notes](./notes.md) for tiered, variable, Islamic, and upfront-payout
special cases.
