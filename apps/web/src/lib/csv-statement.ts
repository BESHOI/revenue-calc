import { MAX_CSV_ROWS } from "./import-limits.ts";
import type { ParsedStatement } from "./statement-parser.ts";
import { parseStatement } from "./statement-parser.ts";

type CsvHeader = {
  index: number;
  date: number;
  valueDate: number;
  description: number;
  debit: number;
  credit: number;
  amount: number;
  balance: number;
};

const DATE_ALIASES = ["date", "transaction date", "txn date", "posting date", "تاريخ", "تاريخ العملية"];
const VALUE_DATE_ALIASES = ["value date", "تاريخ القيمة"];
const DESCRIPTION_ALIASES = [
  "description",
  "details",
  "narration",
  "particulars",
  "transaction",
  "البيان",
  "الوصف",
  "التفاصيل",
];
const DEBIT_ALIASES = ["debit", "withdrawal", "withdrawals", "مدين", "سحب"];
const CREDIT_ALIASES = ["credit", "deposit", "deposits", "دائن", "إيداع", "ايداع"];
const AMOUNT_ALIASES = ["amount", "المبلغ"];
const BALANCE_ALIASES = ["balance", "running balance", "الرصيد"];

const DATE_TOKEN_RE = /\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}|\d{1,2}[- ][A-Za-z\u0600-\u06FF]+[- ]\d{2,4}/;

function normalizeHeader(value: string) {
  return value
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function findColumn(headers: Array<string>, aliases: Array<string>) {
  const exact = headers.findIndex((header) => aliases.includes(header));
  if (exact >= 0) {
    return exact;
  }
  return headers.findIndex((header) => aliases.some((alias) => header.includes(alias)));
}

const DELIMITERS = [",", ";", "\t", "|"];

function findHeader(rows: Array<Array<string>>): CsvHeader | null {
  for (let index = 0; index < Math.min(rows.length, 100); index += 1) {
    const headers = rows[index].map(normalizeHeader);
    const date = findColumn(headers, DATE_ALIASES);
    const description = findColumn(headers, DESCRIPTION_ALIASES);
    const balance = findColumn(headers, BALANCE_ALIASES);
    const debit = findColumn(headers, DEBIT_ALIASES);
    const credit = findColumn(headers, CREDIT_ALIASES);
    const amount = findColumn(headers, AMOUNT_ALIASES);

    if (date < 0 || description < 0 || balance < 0) {
      continue;
    }
    if (date === description || date === balance || description === balance) {
      continue;
    }
    if (amount < 0 && (debit < 0 || credit < 0)) {
      continue;
    }

    return {
      index,
      date,
      valueDate: findColumn(headers, VALUE_DATE_ALIASES),
      description,
      debit,
      credit,
      amount,
      balance,
    };
  }

  return null;
}

function parseCsv(text: string, delimiter: string) {
  const rows: Array<Array<string>> = [];
  let row: Array<string> = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }

  if (field || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function parseAmount(value: string | undefined) {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  let cleaned = trimmed.replaceAll(/[^\d.,()\-+]/g, "").trim();
  if (!cleaned || /^[()+-]+$/.test(cleaned)) {
    return null;
  }

  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");

  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      cleaned = cleaned.replaceAll(".", "").replaceAll(",", ".");
    } else {
      cleaned = cleaned.replaceAll(",", "");
    }
  } else if (lastComma >= 0) {
    const parts = cleaned.split(",");
    const thousands = parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0].length <= 3);
    cleaned = thousands ? cleaned.replaceAll(",", "") : cleaned.replace(",", ".");
  } else if (lastDot >= 0 && cleaned.split(".").length > 2) {
    cleaned = cleaned.replaceAll(".", "");
  }

  const negative =
    (cleaned.startsWith("(") && cleaned.endsWith(")")) ||
    cleaned.startsWith("-") ||
    cleaned.endsWith("-") ||
    /DR\s*$/i.test(trimmed);
  const number = Number(cleaned.replaceAll(/[()\-+]/g, ""));
  return Number.isFinite(number) ? (negative ? -number : number) : null;
}

function dateToken(value: string | undefined) {
  return value?.match(DATE_TOKEN_RE)?.[0] ?? "";
}

export function decodeCsvText(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder("utf-16le").decode(bytes), encoding: "utf-16le" };
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { text: new TextDecoder("utf-16be").decode(bytes), encoding: "utf-16be" };
  }

  const sampleLength = Math.min(bytes.byteLength, 512);
  let evenZeros = 0;
  let oddZeros = 0;

  for (let index = 0; index < sampleLength; index += 1) {
    if (bytes[index] !== 0) {
      continue;
    }
    if (index % 2 === 0) {
      evenZeros += 1;
    } else {
      oddZeros += 1;
    }
  }

  // UTF-16 text without a BOM is mostly ASCII with zero bytes in every other position.
  if (oddZeros > sampleLength / 4 && evenZeros === 0) {
    return { text: new TextDecoder("utf-16le").decode(bytes), encoding: "utf-16le" };
  }
  if (evenZeros > sampleLength / 4 && oddZeros === 0) {
    return { text: new TextDecoder("utf-16be").decode(bytes), encoding: "utf-16be" };
  }

  return { text: new TextDecoder().decode(bytes), encoding: "utf8" };
}

function findTable(text: string) {
  for (const delimiter of DELIMITERS) {
    const rows = parseCsv(text, delimiter);
    const header = findHeader(rows);
    if (header) {
      return { rows, header };
    }
  }

  return null;
}

function sampleDelimiter(text: string) {
  let best = ",";
  let bestColumns = 0;

  for (const delimiter of DELIMITERS) {
    const rows = parseCsv(text, delimiter).slice(0, 20);
    const columns = Math.max(0, ...rows.map((row) => row.length));
    if (columns > bestColumns) {
      best = delimiter;
      bestColumns = columns;
    }
  }

  return best;
}

export function parseCsvStatement(text: string): ParsedStatement {
  const clean = text.replace(/^\uFEFF/, "").replaceAll(/\r\n?/g, "\n");
  const table = findTable(clean);

  if (!table) {
    const rows = parseCsv(clean, sampleDelimiter(clean));
    const firstRow = rows.find((row) => row.some((cell) => cell.trim()));
    const headers = firstRow?.map(normalizeHeader).filter(Boolean).slice(0, 12).join(" | ");
    throw new Error(`Could not find Date, Description, and Balance columns. First row: ${headers || "(empty)"}`);
  }

  const { rows, header } = table;
  if (rows.length > MAX_CSV_ROWS) {
    throw new Error(`Statement must be ${MAX_CSV_ROWS} rows or fewer`);
  }

  const lines = rows
    .slice(0, header.index)
    .map((row) => row.join(" ").trim())
    .filter(Boolean);

  lines.push("Date Description Debit Credit Balance");

  for (const row of rows.slice(header.index + 1)) {
    const valueDate = dateToken(row[header.valueDate]);
    const date = dateToken(row[header.date]) || valueDate;
    const description = row[header.description]?.trim().replaceAll(/\s+/g, " ");
    const balance = parseAmount(row[header.balance]);

    if (!date || !description || balance === null || balance === undefined) {
      continue;
    }

    let debit: number | null = null;
    let credit: number | null = null;

    if (header.debit >= 0 && header.credit >= 0) {
      const debitValue = parseAmount(row[header.debit]);
      const creditValue = parseAmount(row[header.credit]);
      debit = debitValue === null || debitValue === undefined ? null : Math.abs(debitValue);
      credit = creditValue === null || creditValue === undefined ? null : Math.abs(creditValue);
    } else {
      const amount = parseAmount(row[header.amount]);
      if (amount === null || amount === undefined) {
        continue;
      }
      if (amount < 0) {
        debit = Math.abs(amount);
      } else {
        credit = amount;
      }
    }

    if ((debit === null || debit === undefined) && (credit === null || credit === undefined)) {
      continue;
    }

    lines.push(
      [date, valueDate, description, debit ?? 0, credit ?? 0, balance].filter((part) => part !== "").join(" "),
    );
  }

  return parseStatement(lines.join("\n"));
}
