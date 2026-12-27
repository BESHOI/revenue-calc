export type PdfTextItem = {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
};

function median(values: Array<number>) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

const DATE_RE = /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$|^\d{4}-\d{2}-\d{2}$|^\d{1,2}[- ][A-Za-z\u0600-\u06FF]+[- ]\d{2,4}$/;

const MONTH_TOKEN_RE =
  /^(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[-/]\d{2,4}$/i;

function mergeWrappedDates(lines: Array<string>) {
  const output: Array<string> = [];

  for (const line of lines) {
    const previous = output.at(-1);
    if (!previous) {
      output.push(line);
      continue;
    }

    const words = line.split(/\s+/);
    const months: Array<string> = [];

    while (words.length > 0 && MONTH_TOKEN_RE.test(words[0])) {
      months.push(words.shift() ?? "");
    }

    if (months.length === 0) {
      output.push(line);
      continue;
    }

    const previousWords = previous.split(/\s+/);
    let used = 0;

    for (let index = 0; index < 2 && index < previousWords.length; index += 1) {
      if (!/^\d{1,2}-$/.test(previousWords[index])) {
        break;
      }
      const month = months[used];
      if (!month) {
        break;
      }
      previousWords[index] = `${previousWords[index]}${month}`;
      used += 1;
    }

    if (used === 0) {
      output.push(line);
      continue;
    }

    output[output.length - 1] = previousWords.join(" ");

    const remainder = [...months.slice(used), ...words].join(" ").trim();
    if (remainder) {
      output.push(remainder);
    }
  }

  return output;
}

export function layoutPdfLines(items: Array<PdfTextItem>) {
  const visible = items.filter((item) => item.str.trim());
  if (visible.length === 0) {
    return [];
  }

  const lineHeight = Math.max(8, median(visible.map((item) => item.height || item.fontSize || 10)));
  const rowTolerance = lineHeight * 1.25;
  const leftX = Math.min(...visible.map((item) => item.x));
  const leftTolerance = lineHeight * 2;
  const isLeftDate = (item: PdfTextItem) => item.x <= leftX + leftTolerance && DATE_RE.test(item.str.trim());
  const sorted = [...visible].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Array<{ top: number; items: Array<PdfTextItem> }> = [];

  for (const item of sorted) {
    const row = rows.at(-1);
    const startsNextRow = isLeftDate(item) && row?.items.some(isLeftDate);

    if (row && !startsNextRow && row.top - item.y <= rowTolerance) {
      row.items.push(item);
    } else {
      rows.push({ top: item.y, items: [item] });
    }
  }

  return mergeWrappedDates(
    rows.flatMap((row) => {
      const cells = [...row.items].sort((a, b) => a.x - b.x || b.y - a.y);
      let line = "";
      let lastX: number | null = null;

      for (const cell of cells) {
        const text = cell.str.trim();
        if (!text) {
          continue;
        }

        if (!line) {
          line = text;
        } else {
          const sameColumn =
            lastX !== null && lastX !== undefined && Math.abs(cell.x - lastX) <= Math.max(3, cell.fontSize * 0.8);
          line += `${sameColumn && line.endsWith("-") ? "" : " "}${text}`;
        }

        lastX = cell.x;
      }

      const trimmed = line.replaceAll(/\s+/g, " ").trim();
      return trimmed ? [trimmed] : [];
    }),
  );
}
