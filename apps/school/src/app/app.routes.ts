import { Routes } from '@angular/router';
import { AcademicsPageComponent } from './academics-page.component';
import { AuditPageComponent } from './audit-page.component';
import { authGuard } from './auth.guard';
import { BranchesPageComponent } from './branches-page.component';
import { HomeComponent } from './home.component';
import { LearningPageComponent } from './learning-page.component';
import { LoginPageComponent } from './login-page.component';
import { OperationsPageComponent } from './operations-page.component';
import { PeoplePageComponent } from './people-page.component';
import { permissionGuard } from './permission.guard';
import { ReportsPageComponent } from './reports-page.component';
import { SettingsPageComponent } from './settings-page.component';
import { ShellComponent } from './shell.component';
import { StaffPageComponent } from './staff-page.component';

export const routes: Routes = [
  { path: 'login', component: LoginPageComponent },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', component: HomeComponent },
      {
        path: 'branches',
        component: BranchesPageComponent,
        canActivate: [permissionGuard],
        data: { permission: 'organization.branches.view' },
      },
      {
        path: 'academics',
        component: AcademicsPageComponent,
        canActivate: [permissionGuard],
        data: { permissions: ['academics.structure.view', 'academics.classes.view'] },
      },
      {
        path: 'people',
        component: PeoplePageComponent,
        canActivate: [permissionGuard],
        data: { permissions: ['students.records.view', 'students.admissions.view'] },
      },
      {
        path: 'staff',
        component: StaffPageComponent,
        canActivate: [permissionGuard],
        data: { permission: 'hr.staff.view' },
      },
      {
        path: 'operations',
        component: OperationsPageComponent,
        canActivate: [permissionGuard],
        data: {
          permissions: [
            'attendance.records.view',
            'attendance.students.record',
            'fees.invoices.view',
            'fees.structures.view',
            'fees.checkout.initiate',
            'fees.payments.record',
            'expenses.claims.view',
            'accounting.journals.view',
            'accounting.journals.manage',
            'payroll.runs.view',
            'payroll.runs.manage',
            'payroll.payouts.execute',
            'ops.inventory.view',
            'ops.inventory.manage',
          ],
        },
      },
      {
        path: 'learning',
        component: LearningPageComponent,
        canActivate: [permissionGuard],
        data: {
          permissions: [
            'exams.papers.view',
            'exams.results.view',
            'exams.results.manage',
            'lms.courses.view',
            'islamiyyah.records.view',
            'cbt.sessions.view',
            'cbt.sessions.manage',
            'cbt.attempt.take',
            'comms.send',
            'family.notices.publish',
            'offline.sync',
          ],
        },
      },
      {
        path: 'reports',
        component: ReportsPageComponent,
        canActivate: [permissionGuard],
        data: { permissions: ['reports.catalog.view', 'reports.run'] },
      },
      {
        path: 'audit',
        component: AuditPageComponent,
        canActivate: [permissionGuard],
        data: { permission: 'settings.values.view' },
      },
      {
        path: 'settings',
        component: SettingsPageComponent,
        canActivate: [permissionGuard],
        data: { permission: 'settings.values.view' },
      },
    ],
  },
];
