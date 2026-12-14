import { Routes } from '@angular/router';
import { AcademicsPageComponent } from './academics-page.component';
import { AssessmentsPageComponent } from './assessments-page.component';
import { AttendancePageComponent } from './attendance-page.component';
import { AuditPageComponent } from './audit-page.component';
import { authGuard } from './auth.guard';
import { BranchesPageComponent } from './branches-page.component';
import { HomeComponent } from './home.component';
import { LearningPageComponent } from './learning-page.component';
import { LoginPageComponent } from './login-page.component';
import { DocumentsPageComponent } from './documents-page.component';
import { FeesPageComponent } from './fees-page.component';
import { CampusPageComponent } from './campus-page.component';
import { OperationsPageComponent } from './operations-page.component';
import { PublicSiteComponent } from './public-site.component';
import { PeoplePageComponent } from './people-page.component';
import { ProfilePageComponent } from './profile-page.component';
import { permissionGuard } from './permission.guard';
import { ReportsPageComponent } from './reports-page.component';
import { SettingsPageComponent } from './settings-page.component';
import { ShellComponent } from './shell.component';
import { StaffPageComponent } from './staff-page.component';

export const routes: Routes = [
  { path: 'login', component: LoginPageComponent },
  { path: 'site', component: PublicSiteComponent },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', component: HomeComponent },
      { path: 'profile', component: ProfilePageComponent },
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
        path: 'fees',
        component: FeesPageComponent,
        canActivate: [permissionGuard],
        data: {
          permissions: [
            'fees.invoices.view',
            'fees.structures.view',
            'fees.methods.view',
            'fees.checkout.initiate',
            'fees.payments.record',
            'settings.values.view',
          ],
        },
      },
      {
        path: 'attendance',
        component: AttendancePageComponent,
        canActivate: [permissionGuard],
        data: {
          permissions: [
            'attendance.records.view',
            'attendance.students.record',
            'attendance.zones.configure',
            'attendance.self.checkin',
            'attendance.self.checkout',
          ],
        },
      },
      {
        path: 'documents',
        component: DocumentsPageComponent,
        canActivate: [permissionGuard],
        data: {
          permissions: ['documents.letters.view', 'documents.letters.manage'],
        },
      },
      {
        path: 'operations',
        component: OperationsPageComponent,
        canActivate: [permissionGuard],
        data: {
          permissions: [
            'attendance.records.view',
            'attendance.students.record',
            'expenses.claims.view',
            'accounting.journals.view',
            'accounting.journals.manage',
            'payroll.runs.view',
            'payroll.runs.manage',
            'payroll.payouts.execute',
            'ops.inventory.view',
            'ops.inventory.manage',
            'ops.transport.view',
            'ops.transport.manage',
          ],
        },
      },
      {
        path: 'campus',
        component: CampusPageComponent,
        canActivate: [permissionGuard],
        data: {
          permissions: [
            'ops.hostel.view',
            'ops.hostel.manage',
            'ops.clinic.view',
            'ops.clinic.manage',
            'ops.library.view',
            'ops.library.manage',
            'ops.procurement.view',
            'ops.procurement.manage',
            'ops.website.view',
            'ops.website.manage',
          ],
          features: [
            'modules.ops.hostel.enabled',
            'modules.ops.clinic.enabled',
            'modules.ops.library.enabled',
            'modules.ops.procurement.enabled',
            'modules.ops.website.enabled',
          ],
        },
      },
      {
        path: 'assessments',
        component: AssessmentsPageComponent,
        canActivate: [permissionGuard],
        data: {
          permissions: [
            'academics.assignments.view',
            'academics.assignments.manage',
            'exams.schemes.view',
            'exams.schemes.manage',
            'exams.results.view',
            'exams.results.manage',
            'exams.results.approve',
            'exams.report_cards.view',
            'exams.report_cards.manage',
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
            'exams.report_cards.view',
            'exams.report_cards.manage',
            'lms.courses.view',
            'lms.submissions.view',
            'lms.submissions.manage',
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
        data: { permissions: ['settings.values.view', 'settings.values.update'] },
      },
      {
        path: 'settings',
        component: SettingsPageComponent,
        canActivate: [permissionGuard],
        data: { permissions: ['settings.values.view', 'settings.values.update'] },
      },
    ],
  },
];
