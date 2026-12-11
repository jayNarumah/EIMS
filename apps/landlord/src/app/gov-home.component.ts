import { Component } from '@angular/core';
import { OversightDashboardComponent } from './oversight-dashboard.component';

@Component({
  selector: 'pw-gov-home',
  standalone: true,
  imports: [OversightDashboardComponent],
  template: `
    <pw-oversight-dashboard
      audience="government"
      brand="UBE / ZSUBEB"
      title="Government oversight"
      subtitle="Jurisdiction aggregates for schools in your managed scope. No student-level personal data."
    />
  `,
})
export class GovHomeComponent { }
