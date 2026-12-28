import assert from "node:assert/strict";
import { test } from "node:test";

import { parsePayoutCandidates, parseStatement } from "./statement-parser.ts";

void test("parses descending statements using the chronological balance chain", () => {
  const parsed = parseStatement(
    [
      "Opening Balance 100.00",
      "Transaction Date Value Date Description Debit Credit Balance",
      "28-December-2026 28-December-2026 Certificate/term deposit interest-5147480449233400001 26.67 176.67",
      "27-December-2026 27-December-2026 Credit Card Payment INSTRUCTIONS- 50.00 150.00",
      "26-December-2026 26-December-2026 incoming transfer IPN network 200.00 200.00",
      "25-December-2026 25-December-2026 Cash withdrawal from debit card 50.00 0.00",
      "24-December-2026 24-December-2026 Domestic purchases using Visa debit 50.00 50.00",
    ].join("\n"),
  );

  assert.equal(parsed.rows.length, 5);
  assert.deepEqual(
    parsed.rows.map((row) => [row.date, row.debit, row.credit, row.balance]),
    [
      ["2026-12-28", null, 26.67, 176.67],
      ["2026-12-27", 50, null, 150],
      ["2026-12-26", null, 200, 200],
      ["2026-12-25", 50, null, 0],
      ["2026-12-24", 50, null, 50],
    ],
  );
  const candidates = parsePayoutCandidates(parsed.rows);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0]?.certificateId, "5147480449233400001");
});

void test("uses the value date for imported certificate start dates", () => {
  const parsed = parseStatement(
    [
      "Opening Balance 5000.00",
      "Transaction Date Value Date Description Debit Credit Balance",
      "19-April-2026 17-April-2026 514UD13261090001 Certificate/term deposit maturity/ rollover-5147220449233400040 1000.00 6000.00",
    ].join("\n"),
  );

  assert.equal(parsed.certificates.length, 1);
  assert.equal(parsed.certificates[0]?.row.date, "2026-04-19");
  assert.equal(parsed.certificates[0]?.startedAt, "2026-04-17");
});
