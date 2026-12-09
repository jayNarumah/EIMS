import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface BranchSummary {
  id: string;
  code: string;
  name: string;
}

interface SessionSummary {
  id: string;
  code: string;
  name: string;
  startsOn: string;
  endsOn: string;
  status: string;
}

interface TermSummary {
  id: string;
  sessionId: string;
  code: string;
  name: string;
  startsOn: string;
  endsOn: string;
  status: string;
}

interface SectionSummary {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
}

interface SubjectSummary {
  id: string;
  code: string;
  name: string;
}

interface ClassGroupSummary {
  id: string;
  sectionId: string;
  code: string;
  name: string;
}

interface ClassSummary {
  id: string;
  branchId: string;
  sectionId: string;
  sessionId: string;
  code: string;
  name: string;
  status: string;
}

@Component({
  selector: 'pw-academics-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent],
  template: `
    <pw-page-header
      brand="Academics"
      title="Structure"
      subtitle="Sessions, sections, subjects, and branch-scoped classes — names are defined by your institution."
    />

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    <div class="pw-columns">
      @if (auth.hasPermission('academics.structure.manage')) {
        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>New session</h2>
          </header>
          <form class="pw-form" [formGroup]="sessionForm" (ngSubmit)="createSession()">
            <div class="pw-inset">
              <label class="pw-field">
                <span>Code</span>
                <input formControlName="code" placeholder="2026-2027" />
              </label>
              <label class="pw-field">
                <span>Name</span>
                <input formControlName="name" placeholder="2026/2027 Academic Year" />
              </label>
              <label class="pw-field">
                <span>Starts</span>
                <input type="date" formControlName="startsOn" />
              </label>
              <label class="pw-field">
                <span>Ends</span>
                <input type="date" formControlName="endsOn" />
              </label>
            </div>
            <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="sessionForm.invalid || busy()">
              Create session
            </button>
          </form>
        </section>

        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>New term</h2>
          </header>
          <form class="pw-form" [formGroup]="termForm" (ngSubmit)="createTerm()">
            <div class="pw-inset">
              <label class="pw-field">
                <span>Session</span>
                <select formControlName="sessionId">
                  <option value="">Select session</option>
                  @for (session of sessions(); track session.id) {
                    <option [value]="session.id">{{ session.name }}</option>
                  }
                </select>
              </label>
              <label class="pw-field">
                <span>Code</span>
                <input formControlName="code" placeholder="term-1" />
              </label>
              <label class="pw-field">
                <span>Name</span>
                <input formControlName="name" placeholder="First Term" />
              </label>
              <label class="pw-field">
                <span>Starts</span>
                <input type="date" formControlName="startsOn" />
              </label>
              <label class="pw-field">
                <span>Ends</span>
                <input type="date" formControlName="endsOn" />
              </label>
            </div>
            <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="termForm.invalid || busy()">
              Create term
            </button>
          </form>
        </section>

        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>New section</h2>
          </header>
          <form class="pw-form" [formGroup]="sectionForm" (ngSubmit)="createSection()">
            <div class="pw-inset">
              <label class="pw-field">
                <span>Code</span>
                <input formControlName="code" placeholder="primary" />
              </label>
              <label class="pw-field">
                <span>Name</span>
                <input formControlName="name" placeholder="Primary" />
              </label>
            </div>
            <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="sectionForm.invalid || busy()">
              Create section
            </button>
          </form>
        </section>

        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>New subject</h2>
          </header>
          <form class="pw-form" [formGroup]="subjectForm" (ngSubmit)="createSubject()">
            <div class="pw-inset">
              <label class="pw-field">
                <span>Code</span>
                <input formControlName="code" placeholder="math" />
              </label>
              <label class="pw-field">
                <span>Name</span>
                <input formControlName="name" placeholder="Mathematics" />
              </label>
            </div>
            <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="subjectForm.invalid || busy()">
              Create subject
            </button>
          </form>
        </section>

        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>New class group</h2>
          </header>
          <form class="pw-form" [formGroup]="classGroupForm" (ngSubmit)="createClassGroup()">
            <div class="pw-inset">
              <label class="pw-field">
                <span>Section</span>
                <select formControlName="sectionId">
                  <option value="">Select section</option>
                  @for (section of sections(); track section.id) {
                    <option [value]="section.id">{{ section.name }}</option>
                  }
                </select>
              </label>
              <label class="pw-field">
                <span>Code</span>
                <input formControlName="code" />
              </label>
              <label class="pw-field">
                <span>Name</span>
                <input formControlName="name" />
              </label>
            </div>
            <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="classGroupForm.invalid || busy()">
              Create class group
            </button>
          </form>
        </section>
      }

      @if (auth.hasPermission('academics.classes.manage')) {
        <section class="pw-group pw-glass">
          <header class="pw-group-head">
            <h2>New class</h2>
          </header>
          <form class="pw-form" [formGroup]="classForm" (ngSubmit)="createClass()">
            <div class="pw-inset">
              <label class="pw-field">
                <span>Branch</span>
                <select formControlName="branchId">
                  <option value="">Select branch</option>
                  @for (branch of branches(); track branch.id) {
                    <option [value]="branch.id">{{ branch.name }}</option>
                  }
                </select>
              </label>
              <label class="pw-field">
                <span>Session</span>
                <select formControlName="sessionId">
                  <option value="">Select session</option>
                  @for (session of sessions(); track session.id) {
                    <option [value]="session.id">{{ session.name }}</option>
                  }
                </select>
              </label>
              <label class="pw-field">
                <span>Section</span>
                <select formControlName="sectionId">
                  <option value="">Select section</option>
                  @for (section of sections(); track section.id) {
                    <option [value]="section.id">{{ section.name }}</option>
                  }
                </select>
              </label>
              <label class="pw-field">
                <span>Code</span>
                <input formControlName="code" placeholder="p1-a" />
              </label>
              <label class="pw-field">
                <span>Name</span>
                <input formControlName="name" placeholder="Your class name" />
              </label>
            </div>
            <button class="pw-button pw-button-primary pw-button-block" type="submit" [disabled]="classForm.invalid || busy()">
              Create class
            </button>
          </form>
        </section>
      }

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Sessions</h2>
          <p>{{ sessions().length }}</p>
        </header>
        <ul class="pw-list">
          @for (session of sessions(); track session.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ session.name }}</strong>
                <span>{{ session.code }} · {{ session.startsOn }} → {{ session.endsOn }}</span>
              </div>
              <span class="pw-pill">{{ session.status }}</span>
            </li>
          } @empty {
            <li class="pw-row"><div class="pw-row-copy"><span>No sessions yet</span></div></li>
          }
        </ul>
      </section>

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Terms</h2>
          <p>{{ terms().length }}</p>
        </header>
        <ul class="pw-list">
          @for (term of terms(); track term.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ term.name }}</strong>
                <span>{{ term.code }} · {{ term.startsOn }} → {{ term.endsOn }}</span>
              </div>
              <span class="pw-pill">{{ term.status }}</span>
            </li>
          } @empty {
            <li class="pw-row"><div class="pw-row-copy"><span>No terms yet</span></div></li>
          }
        </ul>
      </section>

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Sections</h2>
          <p>{{ sections().length }}</p>
        </header>
        <ul class="pw-list">
          @for (section of sections(); track section.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ section.name }}</strong>
                <span>{{ section.code }}</span>
              </div>
            </li>
          } @empty {
            <li class="pw-row"><div class="pw-row-copy"><span>No sections yet</span></div></li>
          }
        </ul>
      </section>

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Class groups</h2>
          <p>{{ classGroups().length }}</p>
        </header>
        <ul class="pw-list">
          @for (group of classGroups(); track group.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ group.name }}</strong>
                <span>{{ group.code }} · {{ sectionLabel(group.sectionId) }}</span>
              </div>
            </li>
          } @empty {
            <li class="pw-row"><div class="pw-row-copy"><span>No class groups yet</span></div></li>
          }
        </ul>
      </section>

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Subjects</h2>
          <p>{{ subjects().length }}</p>
        </header>
        <ul class="pw-list">
          @for (subject of subjects(); track subject.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ subject.name }}</strong>
                <span>{{ subject.code }}</span>
              </div>
            </li>
          } @empty {
            <li class="pw-row"><div class="pw-row-copy"><span>No subjects yet</span></div></li>
          }
        </ul>
      </section>

      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Classes</h2>
          <p>{{ classes().length }}</p>
        </header>
        <ul class="pw-list">
          @for (klass of classes(); track klass.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ klass.name }}</strong>
                <span>{{ klass.code }} · {{ branchLabel(klass.branchId) }}</span>
              </div>
              <span class="pw-pill">{{ klass.status }}</span>
            </li>
          } @empty {
            <li class="pw-row"><div class="pw-row-copy"><span>No classes yet</span></div></li>
          }
        </ul>
      </section>
    </div>
  `,
})
export class AcademicsPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly branches = signal<BranchSummary[]>([]);
  readonly sessions = signal<SessionSummary[]>([]);
  readonly terms = signal<TermSummary[]>([]);
  readonly sections = signal<SectionSummary[]>([]);
  readonly classGroups = signal<ClassGroupSummary[]>([]);
  readonly subjects = signal<SubjectSummary[]>([]);
  readonly classes = signal<ClassSummary[]>([]);
  readonly busy = signal(false);
  readonly error = signal('');

  readonly sessionForm = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(/^[a-z0-9-]+$/)]],
    name: ['', Validators.required],
    startsOn: ['', Validators.required],
    endsOn: ['', Validators.required],
  });

  readonly termForm = this.fb.nonNullable.group({
    sessionId: ['', Validators.required],
    code: ['', [Validators.required, Validators.pattern(/^[a-z0-9-]+$/)]],
    name: ['', Validators.required],
    startsOn: ['', Validators.required],
    endsOn: ['', Validators.required],
  });

  readonly sectionForm = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(/^[a-z0-9-]+$/)]],
    name: ['', Validators.required],
  });

  readonly subjectForm = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(/^[a-z0-9-]+$/)]],
    name: ['', Validators.required],
  });

  readonly classGroupForm = this.fb.nonNullable.group({
    sectionId: ['', Validators.required],
    code: ['', [Validators.required, Validators.pattern(/^[a-z0-9-]+$/)]],
    name: ['', Validators.required],
  });

  readonly classForm = this.fb.nonNullable.group({
    branchId: ['', Validators.required],
    sessionId: ['', Validators.required],
    sectionId: ['', Validators.required],
    code: ['', [Validators.required, Validators.pattern(/^[a-z0-9-]+$/)]],
    name: ['', Validators.required],
  });

  ngOnInit() {
    this.reload();
  }

  branchLabel(branchId: string): string {
    return this.branches().find((b) => b.id === branchId)?.name ?? branchId.slice(0, 8);
  }

  sectionLabel(sectionId: string): string {
    return this.sections().find((s) => s.id === sectionId)?.name ?? sectionId.slice(0, 8);
  }

  reload() {
    this.error.set('');
    this.http.get<BranchSummary[]>(`${API_BASE}/tenant/branches`).subscribe({
      next: (rows) => this.branches.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load branches'),
    });
    this.http.get<SessionSummary[]>(`${API_BASE}/tenant/academics/sessions`).subscribe({
      next: (rows) => this.sessions.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load sessions'),
    });
    this.http.get<TermSummary[]>(`${API_BASE}/tenant/academics/terms`).subscribe({
      next: (rows) => this.terms.set(rows),
      error: () => undefined,
    });
    this.http.get<SectionSummary[]>(`${API_BASE}/tenant/academics/sections`).subscribe({
      next: (rows) => this.sections.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load sections'),
    });
    this.http.get<SubjectSummary[]>(`${API_BASE}/tenant/academics/subjects`).subscribe({
      next: (rows) => this.subjects.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load subjects'),
    });
    this.http.get<ClassGroupSummary[]>(`${API_BASE}/tenant/academics/class-groups`).subscribe({
      next: (rows) => this.classGroups.set(rows),
      error: () => undefined,
    });
    this.http.get<ClassSummary[]>(`${API_BASE}/tenant/academics/classes`).subscribe({
      next: (rows) => this.classes.set(rows),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed to load classes'),
    });
  }

  createSession() {
    if (this.sessionForm.invalid) {
      return;
    }
    this.busy.set(true);
    const raw = this.sessionForm.getRawValue();
    this.http.post(`${API_BASE}/tenant/academics/sessions`, raw).subscribe({
      next: () => {
        this.busy.set(false);
        this.sessionForm.reset({ code: '', name: '', startsOn: '', endsOn: '' });
        this.reload();
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? 'Session create failed');
      },
    });
  }

  createTerm() {
    if (this.termForm.invalid) {
      return;
    }
    this.busy.set(true);
    const raw = this.termForm.getRawValue();
    this.http.post(`${API_BASE}/tenant/academics/terms`, raw).subscribe({
      next: () => {
        this.busy.set(false);
        this.termForm.reset({
          sessionId: '',
          code: '',
          name: '',
          startsOn: '',
          endsOn: '',
        });
        this.reload();
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? 'Term create failed');
      },
    });
  }

  createSection() {
    if (this.sectionForm.invalid) {
      return;
    }
    this.busy.set(true);
    const raw = this.sectionForm.getRawValue();
    this.http.post(`${API_BASE}/tenant/academics/sections`, raw).subscribe({
      next: () => {
        this.busy.set(false);
        this.sectionForm.reset({ code: '', name: '' });
        this.reload();
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? 'Section create failed');
      },
    });
  }

  createSubject() {
    if (this.subjectForm.invalid) {
      return;
    }
    this.busy.set(true);
    const raw = this.subjectForm.getRawValue();
    this.http.post(`${API_BASE}/tenant/academics/subjects`, raw).subscribe({
      next: () => {
        this.busy.set(false);
        this.subjectForm.reset({ code: '', name: '' });
        this.reload();
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? 'Subject create failed');
      },
    });
  }

  createClassGroup() {
    if (this.classGroupForm.invalid) {
      return;
    }
    this.busy.set(true);
    const raw = this.classGroupForm.getRawValue();
    this.http.post(`${API_BASE}/tenant/academics/class-groups`, raw).subscribe({
      next: () => {
        this.busy.set(false);
        this.classGroupForm.reset({ sectionId: '', code: '', name: '' });
        this.reload();
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? 'Class group create failed');
      },
    });
  }

  createClass() {
    if (this.classForm.invalid) {
      return;
    }
    this.busy.set(true);
    const raw = this.classForm.getRawValue();
    this.http.post(`${API_BASE}/tenant/academics/classes`, raw).subscribe({
      next: () => {
        this.busy.set(false);
        this.classForm.reset({
          branchId: '',
          sessionId: '',
          sectionId: '',
          code: '',
          name: '',
        });
        this.reload();
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? 'Class create failed');
      },
    });
  }
}
