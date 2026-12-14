import PDFDocument from 'pdfkit';
import type { ReportResult } from '@plentywise/contracts';

export async function reportToPdf(result: ReportResult): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(16).text(result.title, { underline: true });
    doc.moveDown(0.4);
    doc.fontSize(9).fillColor('#555555').text(`Report: ${result.key}`);
    doc.text(`Generated: ${result.generatedAt}`);
    doc.fillColor('#000000');
    doc.moveDown();

    doc.fontSize(12).text('Totals', { underline: true });
    doc.moveDown(0.3);
    doc.fontSize(10);
    for (const [key, value] of Object.entries(result.totals ?? {})) {
      doc.text(`${key}: ${String(value)}`);
    }
    doc.moveDown();

    if (result.series?.length) {
      doc.fontSize(12).text('Series', { underline: true });
      doc.moveDown(0.3);
      doc.fontSize(10);
      for (const point of result.series) {
        doc.text(`${point.label}: ${point.value}`);
      }
      doc.moveDown();
    }

    if (result.rows?.length) {
      doc.fontSize(12).text('Rows', { underline: true });
      doc.moveDown(0.3);
      doc.fontSize(9);
      const columns = Object.keys(result.rows[0] ?? {}).slice(0, 6);
      doc.text(columns.join(' | '));
      doc.moveDown(0.2);
      for (const row of result.rows.slice(0, 80)) {
        const line = columns
          .map((column) => {
            const value = row[column];
            if (value == null) {
              return '';
            }
            if (typeof value === 'object') {
              return JSON.stringify(value);
            }
            return String(value);
          })
          .join(' | ');
        doc.text(line, { width: 500 });
      }
      if (result.rows.length > 80) {
        doc.moveDown(0.3);
        doc.text(`… ${result.rows.length - 80} more rows omitted`);
      }
    }

    doc.end();
  });
}
