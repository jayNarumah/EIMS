import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';

@Component({
  selector: 'pw-home-redirect',
  standalone: true,
  template: `<p class="pw-hint">Opening your workspace…</p>`,
})
export class HomeRedirectComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  ngOnInit() {
    void this.router.navigateByUrl(this.auth.homePath(), { replaceUrl: true });
  }
}
