import { Component } from '@angular/core';
import { OversightGenerateReportComponent } from './oversight-generate-report.component';

@Component({
  selector: 'pw-gov-generate-report',
  standalone: true,
  imports: [OversightGenerateReportComponent],
  template: `
    <pw-oversight-generate-report
      audience="government"
      brand="UBE / ZSUBEB"
      homeLabel="Government"
    />
  `,
})
export class GovGenerateReportComponent {}
