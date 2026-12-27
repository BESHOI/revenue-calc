import type { BankSelect } from "@revenue-calc/db/schema/banks";
import type { CertSelect } from "@revenue-calc/db/schema/certs";
import type { RateChange } from "@revenue-calc/finance";
import { piastresToEgp } from "@revenue-calc/finance";

import type { PayoutReportRow } from "./payouts";
import { buildPayoutReportRows } from "./payouts";
import { buildPayoutXlsx } from "./xlsx";

export type ReportFormat = "csv" | "pdf" | "xlsx";

export type ReportFile = {
  fileName: string;
  mimeType: string;
  content: string;
  encoding: "text" | "base64";
  rowCount: number;
};

const PAYOUT_LABELS: Record<CertSelect["payout"], string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  semiannually: "Semiannually",
  annually: "Annually",
  at_maturity: "At maturity",
  daily: "Daily",
};

const PDF_HEADERS = [
  "Date",
  "Type",
  "Certificate",
  "Bank",
  "Currency",
  "Interest",
  "Principal",
  "Rate %",
  "Term (months)",
  "Matures",
  "Payout",
  "Renewable",
];

const CSV_HEADERS = [
  "date",
  "type",
  "certificate_id",
  "certificate",
  "bank",
  "currency",
  "interest",
  "principal",
  "rate_percent",
  "term_months",
  "matures",
  "payout",
  "renewable",
];

type CurrencySummary = {
  currency: string;
  certificates: number;
  payouts: number;
  principal: number;
  interest: number;
};

type ReportRowValues = {
  date: string;
  type: "interest" | "maturity";
  certificateId: string;
  certificate: string;
  bank: string;
  currency: string;
  interest: number;
  principal: number;
  ratePercent: number;
  termMonths: number;
  matures: string;
  payout: CertSelect["payout"];
  renewable: boolean;
};

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function dateTimeKey(date: Date) {
  return `${dateKey(date)} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function summaryByCurrency(rows: Array<PayoutReportRow>): Array<CurrencySummary> {
  const currencies = new Map<string, Array<PayoutReportRow>>();
  for (const row of rows) {
    const list = currencies.get(row.cert.currency) ?? [];
    list.push(row);
    currencies.set(row.cert.currency, list);
  }

  return [...currencies.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, currencyRows]) => {
      const certs = new Map(currencyRows.map((row) => [row.cert.id, row.cert.amount]));
      return {
        currency,
        certificates: certs.size,
        payouts: currencyRows.length,
        principal: [...certs.values()].reduce((sum, amount) => sum + amount, 0),
        interest: currencyRows.reduce((sum, row) => sum + piastresToEgp(row.amountPiastres), 0),
      };
    });
}

function toRowValues(rows: Array<PayoutReportRow>, bankNames: Map<string, string>): Array<ReportRowValues> {
  return rows.map((row) => ({
    date: dateKey(row.date),
    type: row.kind,
    certificateId: row.cert.id,
    certificate: row.cert.name,
    bank: row.cert.bankId ? (bankNames.get(row.cert.bankId) ?? "") : "",
    currency: row.cert.currency,
    interest: piastresToEgp(row.amountPiastres),
    principal: row.cert.amount,
    ratePercent: row.rateBps / 100,
    termMonths: row.cert.termMonths,
    matures: dateKey(row.cert.matureAt),
    payout: row.cert.payout,
    renewable: row.cert.renewable,
  }));
}

function csvCell(value: string | number | boolean) {
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function csvBlock(rows: Array<Array<string | number | boolean>>) {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

function escapeHtml(value: string | number) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function money(value: number) {
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function buildPayoutReport({
  certs,
  banks,
  holidays,
  changesByCert,
  from,
  to,
  format,
}: {
  certs: Array<CertSelect>;
  banks: Array<BankSelect>;
  holidays?: ReadonlySet<string>;
  changesByCert?: Map<string, Array<RateChange>>;
  from: Date;
  to: Date;
  format: ReportFormat;
}): ReportFile {
  const rows = buildPayoutReportRows(
    certs,
    from,
    to,
    new Map(banks.map((bank) => [bank.id, bank.payoutDateRule])),
    holidays,
    changesByCert,
  );
  const bankNames = new Map(banks.map((bank) => [bank.id, bank.name]));
  const summary = summaryByCurrency(rows);
  const values = toRowValues(rows, bankNames);
  const certificateCount = new Set(rows.map((row) => row.cert.id)).size;
  const generated = new Date();
  const generatedAt = dateTimeKey(generated);
  const generatedAtIso = generated.toISOString();
  const period = `${dateKey(from)} to ${dateKey(to)}`;
  const fileBase = `payout-report-${dateKey(from)}-${dateKey(to)}`;

  if (format === "csv") {
    const details = values.map((row) => [
      row.date,
      row.type,
      row.certificateId,
      row.certificate,
      row.bank,
      row.currency,
      row.interest.toFixed(2),
      row.principal.toFixed(2),
      row.ratePercent.toFixed(2),
      row.termMonths,
      row.matures,
      row.payout,
      row.renewable,
    ]);
    const content = [
      CSV_HEADERS,
      ...details,
      [],
      ["Summary"],
      ["certificates", certificateCount],
      ["payouts", rows.length],
      ["currencies", summary.length],
      ["period_from", dateKey(from)],
      ["period_to", dateKey(to)],
      ["generated_at", generatedAtIso],
      [],
      ["Summary by currency"],
      ["currency", "certificates", "payouts", "principal", "interest"],
      ...summary.map((item) => [
        item.currency,
        item.certificates,
        item.payouts,
        item.principal.toFixed(2),
        item.interest.toFixed(2),
      ]),
      [],
      ["Note", "Totals show expected interest; principal is not summed across payouts."],
    ];

    return {
      fileName: `${fileBase}.csv`,
      mimeType: "text/csv;charset=utf-8",
      content: `\uFEFF${csvBlock(content)}`,
      encoding: "text",
      rowCount: rows.length,
    };
  }

  if (format === "xlsx") {
    return {
      fileName: `${fileBase}.xlsx`,
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      content: buildPayoutXlsx({
        rows: values,
        summary,
        certificateCount,
        period,
        generatedAt,
      }),
      encoding: "base64",
      rowCount: rows.length,
    };
  }

  const dataRows = values.map((row) => [
    row.date,
    row.type === "maturity" ? "Maturity" : "Interest",
    row.certificate,
    row.bank,
    row.currency,
    row.interest.toFixed(2),
    row.principal.toFixed(2),
    row.ratePercent.toFixed(2),
    row.termMonths,
    row.matures,
    PAYOUT_LABELS[row.payout],
    row.renewable ? "Yes" : "No",
  ]);
  const totalRows = summary
    .map(
      (item) =>
        `<tr><td colspan="5">Total ${escapeHtml(item.currency)}</td><td class="money">${escapeHtml(money(item.interest))}</td><td colspan="6"></td></tr>`,
    )
    .join("");
  const summaryRows = summary
    .map(
      (item) => `<tr>
        <td><strong>${escapeHtml(item.currency)}</strong></td>
        <td class="money">${escapeHtml(item.certificates)}</td>
        <td class="money">${escapeHtml(item.payouts)}</td>
        <td class="money">${escapeHtml(money(item.principal))}</td>
        <td class="money strong">${escapeHtml(money(item.interest))}</td>
      </tr>`,
    )
    .join("");
  const detailRows = dataRows
    .map(
      (row) =>
        `<tr>${row
          .map((cell, index) => `<td${index === 5 ? ' class="money"' : ""}>${escapeHtml(cell)}</td>`)
          .join("")}</tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>${escapeHtml(`Payout report ${period}`)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; margin: 0; color: #111827; background: #fff; }
  .page { padding: 28px 32px; }
  .header { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; border-bottom: 3px solid #0f766e; padding-bottom: 16px; }
  .eyebrow { color: #0f766e; font-size: 11px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; margin-bottom: 6px; }
  h1 { font-size: 26px; line-height: 1.1; margin: 0; }
  .subtitle { margin-top: 6px; color: #6b7280; font-size: 12px; }
  .generated { color: #6b7280; font-size: 11px; text-align: end; white-space: nowrap; }
  .generated strong { color: #111827; display: block; font-size: 12px; margin-top: 3px; }
  .cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 20px 0; }
  .card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px 14px; background: #f9fafb; }
  .card .label { color: #6b7280; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
  .card .value { display: block; margin-top: 5px; font-size: 20px; font-weight: 700; }
  h2 { font-size: 13px; margin: 24px 0 8px; text-transform: uppercase; letter-spacing: 0.08em; color: #374151; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { background: #0f766e; color: #fff; font-weight: 600; padding: 7px 8px; text-align: start; }
  td { border-bottom: 1px solid #e5e7eb; padding: 6px 8px; text-align: start; vertical-align: top; }
  tbody tr:nth-child(even) td { background: #f9fafb; }
  tfoot td { background: #f3f4f6; font-weight: 700; border-top: 2px solid #0f766e; border-bottom: none; }
  .money { text-align: end; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .strong { font-weight: 700; }
  .summary-table td:first-child { width: 20%; }
  .note { margin-top: 10px; color: #6b7280; font-size: 10px; }
  .footer { margin-top: 20px; padding-top: 10px; border-top: 1px solid #e5e7eb; color: #9ca3af; font-size: 10px; display: flex; justify-content: space-between; gap: 12px; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; break-inside: avoid; }
  @page {
    size: landscape;
    margin: 12mm;
    @bottom-right {
      content: "Page " counter(page) " of " counter(pages);
      font-size: 9px;
      color: #9ca3af;
    }
  }
  @media print { .page { padding: 0; } body { background: #fff; } }
</style>
</head>
<body>
<div class="page">
  <div class="header">
    <div>
      <div class="eyebrow">Revenue Calc</div>
      <h1>Payout report</h1>
      <div class="subtitle">${escapeHtml(period)}</div>
    </div>
    <div class="generated">Generated<strong>${escapeHtml(generatedAt)}</strong></div>
  </div>

  <div class="cards">
    <div class="card"><span class="label">Certificates</span><span class="value">${escapeHtml(certificateCount)}</span></div>
    <div class="card"><span class="label">Payout rows</span><span class="value">${escapeHtml(rows.length)}</span></div>
    <div class="card"><span class="label">Currencies</span><span class="value">${escapeHtml(summary.length)}</span></div>
  </div>

  <h2>Summary by currency</h2>
  <table class="summary-table">
    <thead><tr><th>Currency</th><th class="money">Certificates</th><th class="money">Payouts</th><th class="money">Principal</th><th class="money">Interest</th></tr></thead>
    <tbody>${summaryRows}</tbody>
  </table>
  <div class="note">Totals show expected interest. Principal is the certificate amount and is not summed across payouts.</div>

  <h2>Payout details</h2>
  <table>
    <thead><tr>${PDF_HEADERS.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead>
    <tbody>${detailRows}</tbody>
    <tfoot>${totalRows}</tfoot>
  </table>

  <div class="footer">
    <span>Revenue Calc · Payout report</span>
    <span>${escapeHtml(`${period} · ${rows.length} rows`)}</span>
  </div>
</div>
</body>
</html>`;

  return {
    fileName: `${fileBase}.html`,
    mimeType: "text/html;charset=utf-8",
    content: html,
    encoding: "text",
    rowCount: rows.length,
  };
}
