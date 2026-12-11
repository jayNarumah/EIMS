import { Component } from '@angular/core';
import { OversightGenerateReportComponent } from './oversight-generate-report.component';

@Component({
  selector: 'pw-ngo-generate-report',
  standalone: true,
  imports: [OversightGenerateReportComponent],
  template: `
    <pw-oversight-generate-report
      audience="ngo"
      brand="Programme NGO"
      homeLabel="NGO"
    />
  `,
})
export class NgoGenerateReportComponent {}
