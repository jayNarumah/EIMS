import { Component } from '@angular/core';
import { OversightDashboardComponent } from './oversight-dashboard.component';

@Component({
  selector: 'pw-ngo-home',
  standalone: true,
  imports: [OversightDashboardComponent],
  template: `
    <pw-oversight-dashboard
      audience="ngo"
      brand="NGO programmes"
      title="Programme oversight"
      subtitle="Programme aggregates for schools linked to your organisation. No student-level personal data."
    />
  `,
})
export class NgoHomeComponent {}
