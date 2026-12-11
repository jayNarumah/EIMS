import { Routes } from '@angular/router';
import { AuditPageComponent } from './audit-page.component';
import { authGuard } from './auth.guard';
import { GovGenerateReportComponent } from './gov-generate-report.component';
import { GovHomeComponent } from './gov-home.component';
import { HomeRedirectComponent } from './home-redirect.component';
import { LoginPageComponent } from './login-page.component';
import { NgoGenerateReportComponent } from './ngo-generate-report.component';
import { NgoHomeComponent } from './ngo-home.component';
import { permissionGuard } from './permission.guard';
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
      { path: '', pathMatch: 'full', component: HomeRedirectComponent },
      {
        path: 'schools',
        component: TenantsPageComponent,
        canActivate: [permissionGuard],
        data: { permission: 'platform.tenants.view' },
      },
      {
        path: 'schools/:id',
        component: TenantDetailPageComponent,
        canActivate: [permissionGuard],
        data: { permission: 'platform.tenants.view' },
      },
      { path: 'tenants', pathMatch: 'full', redirectTo: 'schools' },
      { path: 'tenants/:id', redirectTo: 'schools/:id' },
      {
        path: 'reports',
        component: ReportsPageComponent,
        canActivate: [permissionGuard],
        data: { permission: 'platform.reports.view' },
      },
      {
        path: 'gov',
        component: GovHomeComponent,
        canActivate: [permissionGuard],
        data: { permission: 'oversight.reports.view', oversightSurface: 'government' },
      },
      {
        path: 'gov/reports',
        component: GovGenerateReportComponent,
        canActivate: [permissionGuard],
        data: { permission: 'oversight.reports.view', oversightSurface: 'government' },
      },
      {
        path: 'ngo',
        component: NgoHomeComponent,
        canActivate: [permissionGuard],
        data: { permission: 'oversight.reports.view', oversightSurface: 'ngo' },
      },
      {
        path: 'ngo/reports',
        component: NgoGenerateReportComponent,
        canActivate: [permissionGuard],
        data: { permission: 'oversight.reports.view', oversightSurface: 'ngo' },
      },
      {
        path: 'audit',
        component: AuditPageComponent,
        canActivate: [permissionGuard],
        data: { permission: 'platform.audit.view' },
      },
      {
        path: 'settings',
        component: SettingsPageComponent,
        canActivate: [permissionGuard],
        data: { permission: 'platform.settings.view' },
      },
    ],
  },
];
