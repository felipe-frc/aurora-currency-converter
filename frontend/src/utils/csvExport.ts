const FORMULA_PREFIXES = ["=", "+", "-", "@", "\t", "\r"];

export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  let idx = 0;
  while (idx < raw.length && raw.charCodeAt(idx) <= 31) {
    idx++;
  }
  const trimmedStart = raw.slice(idx);
  const safeValue =
    trimmedStart.length > 0 && FORMULA_PREFIXES.includes(trimmedStart[0])
      ? `'${raw}`
      : raw;

  if (/[",\n\r]/.test(safeValue)) {
    return `"${safeValue.replace(/"/g, '""')}"`;
  }

  return safeValue;
}

export function buildSafeCsv(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): string {
  const lines = [
    headers.map(sanitizeCsvCell).join(","),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(",")),
  ];
  return lines.join("\r\n");
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): void {
  const csv = buildSafeCsv(headers, rows);
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface SeriesPoint {
  time: string;
  value: number;
}

export function calculateSimpleMovingAverage(
  points: SeriesPoint[],
  windowSize: number
): SeriesPoint[] {
  if (windowSize <= 1 || points.length < windowSize) {
    return [];
  }

  const result: SeriesPoint[] = [];
  let runningSum = 0;

  for (let i = 0; i < points.length; i++) {
    runningSum += points[i].value;
    if (i >= windowSize) {
      runningSum -= points[i - windowSize].value;
    }
    if (i >= windowSize - 1) {
      result.push({
        time: points[i].time,
        value: Number((runningSum / windowSize).toFixed(6)),
      });
    }
  }

  return result;
}
