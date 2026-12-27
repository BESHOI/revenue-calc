import { createServerFn } from "@tanstack/react-start";
import { extractTextItems, getDocumentProxy } from "unpdf";
import { z } from "zod";

import { decodeCsvText, parseCsvStatement } from "@/lib/csv-statement";
import { MAX_PDF_BYTES, MAX_PDF_MB } from "@/lib/import-limits";
import { layoutPdfLines } from "@/lib/pdf-layout";
import { parseStatement } from "@/lib/statement-parser";
import { authMiddleware } from "@/middleware/auth";

const MAX_PAGES = 80;

function decodeBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

// PDF files start with the ASCII signature "%PDF-".
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d];

function hasPdfSignature(bytes: Uint8Array) {
  return PDF_SIGNATURE.every((byte, index) => bytes[index] === byte);
}

export const parseStatementFile = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    z.object({
      fileName: z.string().max(200),
      data: z
        .string()
        .min(1)
        .max(Math.ceil((MAX_PDF_BYTES * 4) / 3)),
    }),
  )
  .handler(async ({ context, data }) => {
    if (!context.session?.user) {
      throw new Error("You must be signed in");
    }

    const fileName = data.fileName.toLowerCase();
    const isCsv = fileName.endsWith(".csv");
    const isPdfFile = fileName.endsWith(".pdf");
    if (!isCsv && !isPdfFile) {
      throw new Error("Statement must be a PDF or CSV file");
    }

    const bytes = decodeBase64(data.data);
    if (bytes.byteLength === 0) {
      throw new Error("Statement file is empty");
    }
    if (bytes.byteLength > MAX_PDF_BYTES) {
      throw new Error(`Statement must be ${MAX_PDF_MB} MB or smaller`);
    }

    if (isCsv) {
      const { text } = decodeCsvText(bytes);
      if (!text.trim()) {
        throw new Error("Statement file is empty");
      }
      return parseCsvStatement(text);
    }

    if (!hasPdfSignature(bytes)) {
      throw new Error("Statement must be a valid PDF file");
    }

    try {
      const pdf = await getDocumentProxy(bytes).catch(() => {
        throw new Error("Could not read this PDF. It may be damaged.");
      });
      if (pdf.numPages > MAX_PAGES) {
        throw new Error(`Statement must be ${MAX_PAGES} pages or fewer`);
      }

      const { items: pages } = await extractTextItems(pdf).catch(() => {
        throw new Error("Could not read this PDF's text.");
      });
      const pageLines = pages.map((page) => layoutPdfLines(page));
      const lines = pageLines.flat();
      const text = lines.join("\n");
      if (!text.trim()) {
        throw new Error("No text found. Scanned PDFs are not supported yet; export a text PDF or CSV.");
      }

      const parsed = parseStatement(text);

      if (process.env.DEBUG_IMPORT === "1") {
        console.info("[statement-import] PDF parsed", {
          pages: pdf.numPages,
          rows: parsed.rows.length,
          certificates: parsed.certificates.length,
        });
      }

      return parsed;
    } catch (error) {
      console.error("[statement-import] PDF failed", error instanceof Error ? error.message : String(error));
      throw error;
    }
  });
