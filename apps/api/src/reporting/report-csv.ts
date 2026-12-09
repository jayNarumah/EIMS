import type { ReportResult } from '@plentywise/contracts';

export function reportToCsv(result: ReportResult): string {
  const lines: string[] = [];
  lines.push(`report,${escapeCsv(result.key)}`);
  lines.push(`title,${escapeCsv(result.title)}`);
  lines.push(`generatedAt,${escapeCsv(result.generatedAt)}`);
  lines.push('');
  lines.push('totals');
  for (const [key, value] of Object.entries(result.totals)) {
    lines.push(`${escapeCsv(key)},${value}`);
  }
  lines.push('');
  lines.push('series_key,series_label,series_value');
  for (const point of result.series) {
    lines.push(`${escapeCsv(point.key)},${escapeCsv(point.label)},${point.value}`);
  }
  if (result.rows.length) {
    lines.push('');
    const columns = Object.keys(result.rows[0] ?? {});
    lines.push(columns.map(escapeCsv).join(','));
    for (const row of result.rows) {
      lines.push(columns.map((column) => escapeCsv(stringifyCell(row[column]))).join(','));
    }
  }
  return `${lines.join('\n')}\n`;
}

function stringifyCell(value: unknown): string {
  if (value == null) {
    return '';
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}

function escapeCsv(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}
