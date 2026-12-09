import { Routes } from '@angular/router';
import { AcademicsPageComponent } from './academics-page.component';
import { authGuard } from './auth.guard';
import { BranchesPageComponent } from './branches-page.component';
import { HomeComponent } from './home.component';
import { LearningPageComponent } from './learning-page.component';
import { LoginPageComponent } from './login-page.component';
import { OperationsPageComponent } from './operations-page.component';
import { PeoplePageComponent } from './people-page.component';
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
      { path: 'branches', component: BranchesPageComponent },
      { path: 'academics', component: AcademicsPageComponent },
      { path: 'people', component: PeoplePageComponent },
      { path: 'staff', component: StaffPageComponent },
      { path: 'operations', component: OperationsPageComponent },
      { path: 'learning', component: LearningPageComponent },
      { path: 'reports', component: ReportsPageComponent },
      { path: 'settings', component: SettingsPageComponent },
    ],
  },
];
