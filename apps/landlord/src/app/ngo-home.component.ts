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
      subtitle="Reach, attendance, learning and collection rates across programme schools — no student PII or absolute fee amounts."
    />
  `,
})
export class NgoHomeComponent {}
