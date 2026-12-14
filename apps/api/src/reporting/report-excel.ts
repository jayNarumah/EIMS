import type { ReportResult } from '@plentywise/contracts';

/** SpreadsheetML XML workbook (Excel-readable, no extra dependencies). */
export function reportToExcel(result: ReportResult): string {
  const rows: string[] = [];
  rows.push(xmlRow(['Report', result.key]));
  rows.push(xmlRow(['Title', result.title]));
  rows.push(xmlRow(['Generated', result.generatedAt]));
  rows.push(xmlRow([]));

  rows.push(xmlRow(['Totals']));
  for (const [key, value] of Object.entries(result.totals ?? {})) {
    rows.push(xmlRow([key, String(value)]));
  }
  rows.push(xmlRow([]));

  if (result.series?.length) {
    rows.push(xmlRow(['Series key', 'Series label', 'Series value']));
    for (const point of result.series) {
      rows.push(xmlRow([point.key, point.label, String(point.value)]));
    }
    rows.push(xmlRow([]));
  }

  if (result.rows?.length) {
    const columns = Object.keys(result.rows[0] ?? {});
    rows.push(xmlRow(columns));
    for (const row of result.rows) {
      rows.push(
        xmlRow(columns.map((column) => stringifyCell(row[column]))),
      );
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="${escapeXml(truncateSheetName(result.title))}">
  <Table>
${rows.join('\n')}
  </Table>
 </Worksheet>
</Workbook>
`;
}

function xmlRow(cells: string[]): string {
  const inner = cells
    .map((cell) => `<Cell><Data ss:Type="String">${escapeXml(cell)}</Data></Cell>`)
    .join('');
  return `   <Row>${inner}</Row>`;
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

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncateSheetName(title: string): string {
  const cleaned = title.replace(/[[\]:*?/\\]/g, ' ').trim() || 'Report';
  return cleaned.slice(0, 31);
}