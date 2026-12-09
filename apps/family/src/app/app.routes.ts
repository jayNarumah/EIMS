import { Routes } from '@angular/router';
import { authGuard } from './auth.guard';
import { HomeComponent } from './home.component';
import { LoginPageComponent } from './login-page.component';

export const routes: Routes = [
  { path: 'login', component: LoginPageComponent },
  { path: '', component: HomeComponent, canActivate: [authGuard] },
];
