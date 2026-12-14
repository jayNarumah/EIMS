import type { ReportResult } from '@plentywise/contracts';
import { reportToCsv } from './report-csv';
import { reportToPdf } from './report-pdf';
import { ReportingService } from './reporting.service';

const PII_LIKE = /(first_?name|last_?name|guardian|pupil_?id|student_?name|admission_?number|email|phone)/i;

describe('Oversight exports (INT-06 / INV-18)', () => {
  const sampleResult: ReportResult = {
    key: 'government.ube.enrolment',
    title: 'UBE enrolment indicators',
    generatedAt: new Date().toISOString(),
    filters: {},
    totals: {
      students: 1200,
      studentsFemale: 580,
      studentsMale: 610,
      studentsWithDisability: 42,
    },
    series: [{ key: 'NG-ZA-GUS', label: 'Gusau LGA', value: 400 }],
    comparison: null,
    drilldown: null,
    validated: { rowCount: 1, totalsMatchRows: true },
    rows: [
      {
        groupKey: 'gusau-model',
        groupLabel: 'Model School Gusau',
        jurisdictionCode: 'NG-ZA-GUS',
        schoolType: 'government',
        students: 400,
        studentsFemale: 195,
        studentsMale: 205,
      },
    ],
  };

  it('oversight CSV rows omit name-like columns', () => {
    const csv = reportToCsv(sampleResult);
    const dataHeader = csv
      .split('\n')
      .find((line) => line.includes('groupKey') || line.includes('jurisdictionCode'));
    expect(dataHeader).toBeTruthy();
    expect(PII_LIKE.test(dataHeader ?? '')).toBe(false);
    for (const line of csv.split('\n').slice(-5)) {
      if (!line.trim() || line.startsWith('report,')) {
        continue;
      }
      const cols = line.split(',');
      for (const col of cols) {
        expect(PII_LIKE.test(col)).toBe(false);
      }
    }
  });

  it('oversight PDF export contains only aggregate labels', async () => {
    const pdf = await reportToPdf(sampleResult);
    const text = pdf.toString('utf8');
    expect(text.includes('studentsFemale')).toBe(true);
    expect(/firstName|lastName|guardianEmail/i.test(text)).toBe(false);
  });

  it('sample oversight row keys omit pupil identifiers', () => {
    for (const row of sampleResult.rows) {
      for (const key of Object.keys(row)) {
        expect(PII_LIKE.test(key)).toBe(false);
      }
    }
  });
});