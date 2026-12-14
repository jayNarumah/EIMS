import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';

interface PublicPage {
  slug: string;
  title: string;
  bodyText: string;
}

@Component({
  selector: 'pw-public-site',
  standalone: true,
  imports: [PageHeaderComponent],
  template: `
    <main class="pw-page">
      <pw-page-header title="School site" subtitle="Published pages for this institution." />
      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }
      @for (page of pages(); track page.slug) {
        <article class="pw-panel">
          <header class="pw-panel-head"><h2>{{ page.title }}</h2></header>
          <p class="pw-hint">{{ page.bodyText }}</p>
        </article>
      } @empty {
        @if (!error()) {
          <p class="pw-empty">No published pages yet.</p>
        }
      }
    </main>
  `,
})
export class PublicSiteComponent implements OnInit {
  private readonly http = inject(HttpClient);
  readonly pages = signal<PublicPage[]>([]);
  readonly error = signal('');

  ngOnInit() {
    this.http.get<PublicPage[]>(`${API_BASE}/public/website`).subscribe({
      next: (rows) => this.pages.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Site is not available for this host'),
    });
  }
}
