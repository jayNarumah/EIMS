import { Component } from '@angular/core';
import { OversightDashboardComponent } from './oversight-dashboard.component';

@Component({
  selector: 'pw-gov-home',
  standalone: true,
  imports: [OversightDashboardComponent],
  template: `
    <pw-oversight-dashboard
      audience="government"
      brand="Government"
      title="Government Oversight"
      subtitle="Jurisdiction Coverage, Enrolment, Attendance and Learning Signals across Bound Schools."
    />
  `,
})
export class GovHomeComponent { }
