// fflate only packs the XLSX ZIP container. The workbook XML is generated below.
import { strToU8, zipSync } from "fflate";

export type XlsxRow = {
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
  payout: string;
  renewable: boolean;
};

export type XlsxSummary = {
  currency: string;
  certificates: number;
  payouts: number;
  principal: number;
  interest: number;
};

const STYLE = {
  default: 0,
  title: 1,
  subtitle: 2,
  section: 3,
  cardLabel: 4,
  cardValue: 5,
  header: 6,
  text: 7,
  money: 8,
  integer: 9,
  rate: 10,
  totalText: 11,
  totalMoney: 12,
  note: 13,
  summaryCenter: 14,
} as const;

const PAYOUT_LABELS: Record<string, string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  semiannually: "Semiannually",
  annually: "Annually",
  at_maturity: "At maturity",
  daily: "Daily",
};

function xmlEscape(value: string | number) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function columnName(index: number) {
  let name = "";
  let value = index + 1;
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function textCell(ref: string, value: string, style: number) {
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
}

function numberCell(ref: string, value: number, style: number) {
  return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
}

function emptyCell(ref: string, style: number) {
  return `<c r="${ref}" s="${style}"/>`;
}

function row(index: number, height: number, cells: string) {
  return `<row r="${index}" ht="${height}" customHeight="1">${cells}</row>`;
}

const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="9">
<font><sz val="11"/><color rgb="FF111827"/><name val="Calibri"/></font>
<font><b/><sz val="20"/><color rgb="FF0F766E"/><name val="Calibri"/></font>
<font><sz val="10"/><color rgb="FF6B7280"/><name val="Calibri"/></font>
<font><b/><sz val="9"/><color rgb="FF6B7280"/><name val="Calibri"/></font>
<font><b/><sz val="16"/><color rgb="FF111827"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FF111827"/><name val="Calibri"/></font>
<font><sz val="11"/><color rgb="FF111827"/><name val="Calibri"/></font>
<font><sz val="10"/><color rgb="FF6B7280"/><name val="Calibri"/></font>
</fonts>
<fills count="6">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF0F766E"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF9FAFB"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF3F4F6"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="3">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFE5E7EB"/></left><right style="thin"><color rgb="FFE5E7EB"/></right><top style="thin"><color rgb="FFE5E7EB"/></top><bottom style="thin"><color rgb="FFE5E7EB"/></bottom><diagonal/></border>
<border><left/><right/><top style="medium"><color rgb="FF0F766E"/></top><bottom/><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="15">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="bottom"/></xf>
<xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="4" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="5" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="7" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="4" fontId="7" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="1" fontId="7" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="2" fontId="7" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="6" fillId="5" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="4" fontId="6" fillId="5" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="8" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="7" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function summarySheet(input: {
  certificateCount: number;
  rows: Array<XlsxRow>;
  summary: Array<XlsxSummary>;
  period: string;
  generatedAt: string;
}) {
  const rows: Array<string> = [
    row(1, 30, textCell("A1", "Payout report", STYLE.title)),
    row(2, 18, textCell("A2", `Period: ${input.period} · Generated: ${input.generatedAt}`, STYLE.subtitle)),
    row(3, 8, ""),
    row(
      4,
      18,
      textCell("A4", "CERTIFICATES", STYLE.cardLabel) +
        textCell("B4", "PAYOUTS", STYLE.cardLabel) +
        textCell("C4", "CURRENCIES", STYLE.cardLabel),
    ),
    row(
      5,
      26,
      numberCell("A5", input.certificateCount, STYLE.cardValue) +
        numberCell("B5", input.rows.length, STYLE.cardValue) +
        numberCell("C5", input.summary.length, STYLE.cardValue),
    ),
    row(6, 8, ""),
    row(7, 20, textCell("A7", "SUMMARY BY CURRENCY", STYLE.section)),
    row(
      8,
      22,
      textCell("A8", "Currency", STYLE.header) +
        textCell("B8", "Certificates", STYLE.header) +
        textCell("C8", "Payouts", STYLE.header) +
        textCell("D8", "Principal", STYLE.header) +
        textCell("E8", "Interest", STYLE.header),
    ),
  ];

  let rowIndex = 9;
  for (const item of input.summary) {
    rows.push(
      row(
        rowIndex,
        18,
        textCell(`A${rowIndex}`, item.currency, STYLE.summaryCenter) +
          numberCell(`B${rowIndex}`, item.certificates, STYLE.integer) +
          numberCell(`C${rowIndex}`, item.payouts, STYLE.integer) +
          numberCell(`D${rowIndex}`, item.principal, STYLE.money) +
          numberCell(`E${rowIndex}`, item.interest, STYLE.money),
      ),
    );
    rowIndex += 1;
  }

  rows.push(
    row(
      rowIndex + 1,
      30,
      textCell(
        `A${rowIndex + 1}`,
        "Totals show expected interest. Principal is the certificate amount and is not summed across payouts.",
        STYLE.note,
      ),
    ),
  );

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols><col min="1" max="1" width="26" customWidth="1"/><col min="2" max="2" width="16" customWidth="1"/><col min="3" max="3" width="16" customWidth="1"/><col min="4" max="4" width="18" customWidth="1"/><col min="5" max="5" width="18" customWidth="1"/><col min="6" max="6" width="18" customWidth="1"/></cols>
<sheetData>${rows.join("")}</sheetData>
<pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0" paperSize="9"/>
</worksheet>`;
}

function detailsSheet(input: { rows: Array<XlsxRow>; summary: Array<XlsxSummary> }) {
  const headers = [
    "Date",
    "Type",
    "Certificate ID",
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
  const headerRow = row(
    1,
    32,
    headers.map((header, index) => textCell(`${columnName(index)}1`, header, STYLE.header)).join(""),
  );
  const rows: Array<string> = [headerRow];

  input.rows.forEach((item, index) => {
    const rowIndex = index + 2;
    rows.push(
      row(
        rowIndex,
        18,
        textCell(`A${rowIndex}`, item.date, STYLE.text) +
          textCell(`B${rowIndex}`, item.type === "maturity" ? "Maturity" : "Interest", STYLE.text) +
          textCell(`C${rowIndex}`, item.certificateId, STYLE.text) +
          textCell(`D${rowIndex}`, item.certificate, STYLE.text) +
          textCell(`E${rowIndex}`, item.bank, STYLE.text) +
          textCell(`F${rowIndex}`, item.currency, STYLE.text) +
          numberCell(`G${rowIndex}`, item.interest, STYLE.money) +
          numberCell(`H${rowIndex}`, item.principal, STYLE.money) +
          numberCell(`I${rowIndex}`, item.ratePercent, STYLE.rate) +
          numberCell(`J${rowIndex}`, item.termMonths, STYLE.integer) +
          textCell(`K${rowIndex}`, item.matures, STYLE.text) +
          textCell(`L${rowIndex}`, PAYOUT_LABELS[item.payout] ?? item.payout, STYLE.text) +
          textCell(`M${rowIndex}`, item.renewable ? "Yes" : "No", STYLE.text),
      ),
    );
  });

  const lastDataRow = input.rows.length + 1;
  let totalRow = lastDataRow + 2;
  for (const item of input.summary) {
    rows.push(
      row(
        totalRow,
        20,
        emptyCell(`A${totalRow}`, STYLE.totalText) +
          emptyCell(`B${totalRow}`, STYLE.totalText) +
          emptyCell(`C${totalRow}`, STYLE.totalText) +
          emptyCell(`D${totalRow}`, STYLE.totalText) +
          emptyCell(`E${totalRow}`, STYLE.totalText) +
          textCell(`F${totalRow}`, `Total ${item.currency}`, STYLE.totalText) +
          numberCell(`G${totalRow}`, item.interest, STYLE.totalMoney) +
          emptyCell(`H${totalRow}`, STYLE.totalText) +
          emptyCell(`I${totalRow}`, STYLE.totalText) +
          emptyCell(`J${totalRow}`, STYLE.totalText) +
          emptyCell(`K${totalRow}`, STYLE.totalText) +
          emptyCell(`L${totalRow}`, STYLE.totalText) +
          emptyCell(`M${totalRow}`, STYLE.totalText),
      ),
    );
    totalRow += 1;
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols><col min="1" max="1" width="12" customWidth="1"/><col min="2" max="2" width="10" customWidth="1"/><col min="3" max="3" width="38" customWidth="1"/><col min="4" max="4" width="42" customWidth="1"/><col min="5" max="5" width="28" customWidth="1"/><col min="6" max="6" width="10" customWidth="1"/><col min="7" max="7" width="14" customWidth="1"/><col min="8" max="8" width="14" customWidth="1"/><col min="9" max="9" width="12" customWidth="1"/><col min="10" max="10" width="14" customWidth="1"/><col min="11" max="11" width="12" customWidth="1"/><col min="12" max="12" width="14" customWidth="1"/><col min="13" max="13" width="12" customWidth="1"/></cols>
<sheetData>${rows.join("")}</sheetData>
<autoFilter ref="A1:M${lastDataRow}"/>
<pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0" paperSize="9"/>
</worksheet>`;
}

export function buildPayoutXlsx(input: {
  rows: Array<XlsxRow>;
  summary: Array<XlsxSummary>;
  certificateCount: number;
  period: string;
  generatedAt: string;
}) {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>
<sheet name="Summary" sheetId="1" r:id="rId1"/>
<sheet name="Details" sheetId="2" r:id="rId2"/>
</sheets>
</workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const zip = zipSync(
    {
      "[Content_Types].xml": strToU8(contentTypes),
      "_rels/.rels": strToU8(rootRels),
      "xl/workbook.xml": strToU8(workbook),
      "xl/_rels/workbook.xml.rels": strToU8(workbookRels),
      "xl/styles.xml": strToU8(stylesXml),
      "xl/worksheets/sheet1.xml": strToU8(summarySheet(input)),
      "xl/worksheets/sheet2.xml": strToU8(detailsSheet(input)),
    },
    { level: 6 },
  );

  return Buffer.from(zip).toString("base64");
}
