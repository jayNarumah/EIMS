import { Routes } from '@angular/router';
import { AuditPageComponent } from './audit-page.component';
import { authGuard } from './auth.guard';
import { LoginPageComponent } from './login-page.component';
import { ReportsPageComponent } from './reports-page.component';
import { SettingsPageComponent } from './settings-page.component';
import { ShellComponent } from './shell.component';
import { TenantDetailPageComponent } from './tenant-detail-page.component';
import { TenantsPageComponent } from './tenants-page.component';

export const routes: Routes = [
  { path: 'login', component: LoginPageComponent },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'tenants' },
      { path: 'tenants', component: TenantsPageComponent },
      { path: 'tenants/:id', component: TenantDetailPageComponent },
      { path: 'reports', component: ReportsPageComponent },
      { path: 'audit', component: AuditPageComponent },
      { path: 'settings', component: SettingsPageComponent },
    ],
  },
];
