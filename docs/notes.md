# Data notes — Egyptian rates dataset (`data/`)

## Ceased banks (in `banks.json` with `active:false`)

Kept so old certificates still resolve to a bank. All were acquired:

- Barclays Egypt → Attijariwafa Bank
- Bank of Nova Scotia Egypt → Arab African International Bank (AAIB)
- BNP Paribas Egypt → Emirates NBD
- Piraeus Bank Egypt → Al Ahli Bank of Kuwait (ABK)
- Bank Audi Egypt → First Abu Dhabi Bank (FAB)
- Blom Bank Egypt → Bank ABC
- National Bank of Greece Egypt → ceasing operations (approved)
- National Bank of Oman Egypt → ceasing operations (approved)

## Gaps (marked in files, seed should skip)

- ADIB suk history 2020–2023 — not published anywhere found (2 passes)
- Faisal quarterly returns 2020–2022 — archive starts 2023
- Al-Baraka history 2020–21 + 2023–24
- AAIB numeric history 2020–24 (products confirmed, rates unpublished)
- EG-Bank 2020 + 2022–26 (only 2021 Mega Saving found)
- QNB Shehadty FX rates — PDF exists but not machine-readable
- Alexbank FX deposit rates — advertised, "rates on request"
- NBE SAR — no schedule exists at all

## Guessed rows (3, `note` contains "Inferred", all NBE variable)

Derived as CBE deposit + 25bps where the contract defines the formula.
Exclude if strict sourcing required.

## Special cases for schema + math

- **Islamic "rates" are expected profit, not guaranteed** (ADIB/Faisal/Al-Baraka). Never compare directly with fixed; store `rateType: variable` + flag.
- **Faisal ~4–5% figures are QUARTERLY period returns, not annualized.** Do not annualize by ×4 without confirming convention.
- **Upfront-payout USD certs** (NBE Fawran, BM Qimma USD): full 3y interest paid day-one in EGP. Accrual math differs — principal + lump sum, not periodic.
- **Tiered/step-down certs**: headline = year-1 rate only. Always use `rateY1/2/3Bps`, never `rateBps` alone.
- **Variable certs**: rate moves with CBE/CONIA. Recompute from `cbe-corridor.json` via `baseRate + spreadBps`, respecting `floorBps`.
- **`payout` values outside monthly/quarterly/annually/at_maturity**: `semiannually` (CIB 2021), `daily` (NBE 23% 1y — recorded as at_maturity), `null` (unstated). Schema needs an extended enum or raw string.
- **`approx` rows** (26 live offers): aggregator estimates. OK for comparison, not for accrual.
- **Undated live rows** (12: ADIB/Al-Baraka/AAIB/EG-Bank): stamp seed date as `effectiveFrom` when loading.
- **El Ekhtiar USD (BM)**: priced as discounted cost (895 USD for 5y), not a rate — needs special handling, not a plain `rateBps`.
- **AAIB 18m bullet**: 22% cumulative over 18 months (1422 BPS effective p.a.). Store both figures.
- **BM EUR variable 272 BPS**: odd precise figure from official PDF — kept exact, verify before use.
- **BdC EUR/SAR 0.5 BPS (0.005%)**: rounds to 1 BPS; exact % preserved in `note`.
- **Overlaps between files**: FX agent re-found some USD rows already in history files (different sources = cross-confirmation). Dedupe on `(bank, product, from)` at seed time, don't double-insert.
-

## history page

i think we will need a page to view history of certs like if this renmaed or auto renewed

## feedback

I think i will need to make a feedback page, maybe voting system if needed

## privacy && disclaimer

we need to add pages for terms & conditions for app and certs if needed, privacy,security and disclaimer of any financial or legal liability.

## Certificate service notes

Moved here when the unused Hono `/certs` placeholder was removed.

- Use a short id slice for display (`cert-a1b2c3d4`). If the name ever needs to be unique, use the full UUID instead. For a display name, the short version is fine.
- Generate the name in the service, not in the database. A DB default cannot reference `id` or `createdAt`.
- Generate the id before building the name, so both are available:

  ```ts
  const id = crypto.randomUUID();
  const name = input.name?.trim() || `cert-${id.slice(0, 8)}`;
  ```

- `matureAt` is calculated from `startedAt + termMonths`. Open question: should the default term be 3 years?
- `breakable` depends on time, so calculate it when reading, not when storing. Open question: can it be broken after 6 months, or is it automatically renewed by the bank within one day?
- `wasRenewed` is set when a renewal is recorded. Open question: should a different term or rate force a renewal? For example, a 3-year certificate started in 2016 and matured in 2026.

Join example for reading a certificate with its bank:

```ts
db.select({
  certs,
  bankName: banks.name,
  bankPreviousName: banks.previousName,
})
  .from(certs)
  .leftJoin(banks, eq(certs.bankId, banks.id));
```

Rate notes:

- 1 bps = 0.01%
- 100 bps = 1%
- 2200 bps = 22%
- 2250 bps = 22.5%

`rateBps` is an integer so 22.5% becomes `2250`, with no floating-point rounding. To display it, divide by 100:

```ts
const percent = cert.rateBps / 100; // 2200 → 22
```

In finance, basis points are the standard way to talk about small rate differences. "The bank raised the rate by 25 bps" means 0.25%.
