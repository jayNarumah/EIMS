import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ConfirmService, ModalComponent, PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { BranchContextService } from './branch-context.service';

type Tab = 'assignments' | 'schemes' | 'scores' | 'results';

interface NamedRow {
  id: string;
  name: string;
  code?: string;
}

interface TeachingAssignment {
  id: string;
  staffUserId: string;
  staffName: string;
  staffEmail: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  status: string;
}

interface ClassSubject {
  subjectId: string;
  code: string;
  name: string;
}

interface RosterStudent {
  studentId: string;
  admissionNumber: string;
  studentName: string;
  status: string;
}

interface SchemeComponent {
  code: string;
  name: string;
  maxMarks: number;
  weightBps: number;
}

interface GradeBand {
  label: string;
  minPercent: number;
  maxPercent: number;
  remark?: string | null;
}

interface AssessmentScheme {
  id: string | null;
  code: string;
  name: string;
  passMarkPercent: number;
  isDefault: boolean;
  components: SchemeComponent[];
  gradeBands: GradeBand[];
}

interface ScoreStudent {
  studentId: string;
  admissionNumber: string;
  studentName: string;
  resultId: string | null;
  scoreMarks: number | null;
  workflowStatus: string | null;
  locked: boolean;
  componentScores: Record<string, number>;
  draftCa?: number | null;
  draftExam?: number | null;
  selected?: boolean;
}

interface ReportCard {
  id: string;
  studentId: string;
  studentName?: string;
  admissionNumber?: string;
  averagePercent: number;
  gradeLabel: string;
  status: string;
  periodName?: string;
  lines?: Array<{ title: string; scoreMarks: number; totalMarks: number; percent: number }>;
  html?: string;
  issuedAt: string;
}

@Component({
  selector: 'pw-assessments-page',
  standalone: true,
  imports: [DatePipe, ReactiveFormsModule, PageHeaderComponent, ModalComponent],
  template: `
    <div class="pw-page pw-assess-page">
    <pw-page-header
      [crumbs]="[{ label: 'Home', link: '/' }, { label: 'Assessments' }]"
      title="Assessments"
      subtitle="Assign teachers and subjects, configure schemes, enter scores, then generate and approve results."
    >
      @if (tab() === 'assignments' && auth.hasPermission('academics.assignments.manage')) {
        <button type="button" class="pw-button pw-button-primary" (click)="openTeachModal()">
          Assign teacher
        </button>
      }
      @if (tab() === 'schemes' && auth.hasPermission('exams.schemes.manage')) {
        <button type="button" class="pw-button pw-button-primary" (click)="openSchemeModal()">
          New scheme
        </button>
      }
      @if (tab() === 'results' && auth.hasPermission('exams.report_cards.manage')) {
        <button type="button" class="pw-button pw-button-primary" (click)="generateCards()" [disabled]="busy()">
          Generate results
        </button>
      }
    </pw-page-header>

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }
    @if (notice()) {
      <p class="pw-banner" role="status">{{ notice() }}</p>
    }

    <nav class="pw-tabs" aria-label="Assessment sections">
      <button type="button" class="pw-tab" [class.is-active]="tab() === 'assignments'" (click)="setTab('assignments')">
        Assignments
      </button>
      <button type="button" class="pw-tab" [class.is-active]="tab() === 'schemes'" (click)="setTab('schemes')">
        Schemes
      </button>
      <button type="button" class="pw-tab" [class.is-active]="tab() === 'scores'" (click)="setTab('scores')">
        Score entry
      </button>
      <button type="button" class="pw-tab" [class.is-active]="tab() === 'results'" (click)="setTab('results')">
        Results
      </button>
    </nav>

    @if (tab() === 'assignments') {
      <div class="pw-assess-grid">
        <section class="pw-panel pw-assign-board">
          <div class="pw-panel-head">
            <div>
              <h2>Class subjects</h2>
              <p>Offer subjects on a class, then assign teachers.</p>
            </div>
          </div>
          <div class="pw-filters">
            <label class="pw-field">
              <span>Class</span>
              <select [value]="selectedClassId()" (change)="onClassChange($event)">
                <option value="">Select class</option>
                @for (row of classes(); track row.id) {
                  <option [value]="row.id">{{ row.name }}</option>
                }
              </select>
            </label>
          </div>
          @if (selectedClassId()) {
            <div class="pw-subject-chips">
              @for (subject of allSubjects(); track subject.id) {
                <button
                  type="button"
                  class="pw-subject-chip"
                  [class.is-on]="classSubjectIds().has(subject.id)"
                  [disabled]="!auth.hasPermission('academics.assignments.manage') || busy()"
                  (click)="toggleClassSubject(subject.id)"
                >
                  <strong>{{ subject.code }}</strong>
                  <span>{{ subject.name }}</span>
                </button>
              }
            </div>
            <div class="pw-actions pw-assess-save">
              <button
                type="button"
                class="pw-button pw-button-primary"
                [disabled]="!auth.hasPermission('academics.assignments.manage') || busy()"
                (click)="saveClassSubjects()"
              >
                Save class subjects
              </button>
            </div>
          } @else {
            <div class="pw-empty"><strong>Choose a class</strong><p>Subject offerings appear here.</p></div>
          }
        </section>

        <section class="pw-panel pw-assign-board">
          <div class="pw-panel-head">
            <div>
              <h2>Student roster</h2>
              <p>Active enrolments on the selected class.</p>
            </div>
            <span class="pw-pill">{{ roster().length }} learners</span>
          </div>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr>
                  <th>Admission</th>
                  <th>Student</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                @for (row of roster(); track row.studentId) {
                  <tr>
                    <td>{{ row.admissionNumber }}</td>
                    <td>{{ row.studentName }}</td>
                    <td><span class="pw-pill" data-tone="positive">{{ row.status }}</span></td>
                  </tr>
                } @empty {
                  <tr><td colspan="3" class="pw-table-empty">No active students on this class.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section class="pw-panel pw-assess-teach">
        <div class="pw-panel-head">
          <div>
            <h2>Teaching assignments</h2>
            <p>Who teaches which subject on which class.</p>
          </div>
        </div>
        <div class="pw-teach-cards">
          @for (row of teaching(); track row.id) {
            <article class="pw-teach-card">
              <div class="pw-teach-avatar">{{ initials(row.staffName) }}</div>
              <div class="pw-teach-copy">
                <strong>{{ row.staffName }}</strong>
                <span>{{ row.staffEmail }}</span>
                <p>
                  <em>{{ row.subjectName }}</em>
                  · {{ row.className }}
                </p>
              </div>
              <span class="pw-pill" [attr.data-tone]="row.status === 'active' ? 'positive' : undefined">{{ row.status }}</span>
            </article>
          } @empty {
            <div class="pw-empty"><strong>No teaching assignments yet</strong><p>Assign a teacher to a class subject.</p></div>
          }
        </div>
      </section>
    }

    @if (tab() === 'schemes') {
      <div class="pw-scheme-grid">
        @for (scheme of schemes(); track scheme.id ?? scheme.code) {
          <article class="pw-scheme-card" [class.is-default]="scheme.isDefault">
            <header>
              <div>
                <p class="pw-kicker">{{ scheme.code }}</p>
                <h3>{{ scheme.name }}</h3>
              </div>
              @if (scheme.isDefault) {
                <span class="pw-pill" data-tone="positive">Default</span>
              }
            </header>
            <p class="pw-scheme-pass">Pass mark {{ scheme.passMarkPercent }}%</p>
            <div class="pw-scheme-components">
              @for (component of scheme.components; track component.code) {
                <div>
                  <strong>{{ component.name }}</strong>
                  <span>{{ component.maxMarks }} marks · {{ component.weightBps / 100 }}%</span>
                </div>
              }
            </div>
            <div class="pw-grade-strip">
              @for (band of scheme.gradeBands; track band.label) {
                <span [attr.data-grade]="band.label">{{ band.label }}</span>
              }
            </div>
          </article>
        } @empty {
          <div class="pw-empty"><strong>No schemes</strong><p>Create an assessment scheme to drive grades.</p></div>
        }
      </div>
    }

    @if (tab() === 'scores') {
      <section class="pw-panel">
        <div class="pw-filters">
          <label class="pw-field">
            <span>Period</span>
            <select [value]="scorePeriodId()" (change)="onScorePeriodChange($any($event.target).value)">
              <option value="">Optional period</option>
              @for (row of periods(); track row.id) {
                <option [value]="row.id">{{ row.name }}</option>
              }
            </select>
          </label>
          <label class="pw-field">
            <span>Class</span>
            <select [value]="scoreClassId()" (change)="scoreClassId.set(($any($event.target)).value); loadScoreGrid()">
              <option value="">Select class</option>
              @for (row of classes(); track row.id) {
                <option [value]="row.id">{{ row.name }}</option>
              }
            </select>
          </label>
          <label class="pw-field">
            <span>Paper</span>
            <select [value]="scorePaperId()" (change)="scorePaperId.set(($any($event.target)).value); loadScoreGrid()">
              <option value="">Select paper</option>
              @for (row of papers(); track row.id) {
                <option [value]="row.id">{{ row.title }} ({{ row.totalMarks }})</option>
              }
            </select>
          </label>
        </div>

        @if (scoreScheme(); as scheme) {
          <p class="pw-hint">Using scheme <strong>{{ scheme.name }}</strong> — enter CA/Exam or total.</p>
        }
        @if (scorePeriodClosed()) {
          <p class="pw-banner" role="status">This result period is closed. Score entry is locked.</p>
        }

        <div class="pw-score-toolbar">
          <button type="button" class="pw-button pw-button-secondary" [disabled]="busy() || scorePeriodClosed()" (click)="saveScores()">
            Save drafts
          </button>
          <button type="button" class="pw-button pw-button-secondary" [disabled]="busy() || scorePeriodClosed()" (click)="submitSelected()">
            Submit selected
          </button>
          @if (auth.hasPermission('exams.results.approve')) {
            <button type="button" class="pw-button pw-button-primary" [disabled]="busy()" (click)="approveSelected()">
              Approve selected
            </button>
            <button type="button" class="pw-button pw-button-secondary" [disabled]="busy()" (click)="rejectSelected()">
              Reject selected
            </button>
          }
        </div>

        <div class="pw-table-wrap pw-score-grid-wrap">
          <table class="pw-table pw-score-grid">
            <thead>
              <tr>
                <th></th>
                <th>Admission</th>
                <th>Student</th>
                <th>CA</th>
                <th>Exam</th>
                <th>Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              @for (row of scoreStudents(); track row.studentId; let i = $index) {
                <tr [class.is-locked]="row.locked">
                  <td>
                    <input
                      type="checkbox"
                      [checked]="!!row.selected"
                      [disabled]="!row.resultId"
                      (change)="toggleScoreSelect(i, $event)"
                    />
                  </td>
                  <td>{{ row.admissionNumber }}</td>
                  <td>{{ row.studentName }}</td>
                  <td>
                    <input
                      class="pw-score-input"
                      type="number"
                      min="0"
                      [value]="row.draftCa ?? row.componentScores['ca'] ?? ''"
                      [disabled]="row.locked || row.workflowStatus === 'submitted' || row.workflowStatus === 'approved'"
                      (input)="setDraftComponent(i, 'ca', $event)"
                    />
                  </td>
                  <td>
                    <input
                      class="pw-score-input"
                      type="number"
                      min="0"
                      [value]="row.draftExam ?? row.componentScores['exam'] ?? ''"
                      [disabled]="row.locked || row.workflowStatus === 'submitted' || row.workflowStatus === 'approved'"
                      (input)="setDraftComponent(i, 'exam', $event)"
                    />
                  </td>
                  <td>
                    <strong>{{ previewTotal(row) ?? '—' }}</strong>
                  </td>
                  <td>
                    @if (row.workflowStatus) {
                      <span class="pw-pill" [attr.data-tone]="statusTone(row.workflowStatus)">{{ row.workflowStatus }}</span>
                    } @else {
                      <span class="pw-pill">new</span>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="7" class="pw-table-empty">Select a class and paper to enter scores.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    @if (tab() === 'results') {
      @if (periods().length && auth.hasPermission('exams.report_cards.view')) {
        <section class="pw-table-section">
          <header class="pw-table-section-head">
            <div>
              <h2>Result periods</h2>
              <p>Close a period to stop score entry, then publish when results are ready for families.</p>
            </div>
          </header>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Period</th><th>Code</th><th>Status</th><th></th></tr></thead>
              <tbody>
                @for (row of periods(); track row.id) {
                  <tr>
                    <td>{{ row.name }}</td>
                    <td>{{ row.code }}</td>
                    <td><span class="pw-pill" [attr.data-tone]="row.status === 'published' ? 'positive' : row.status === 'closed' ? 'warning' : null">{{ row.status || 'open' }}</span></td>
                    <td>
                      @if (auth.hasPermission('exams.report_cards.manage')) {
                        <div class="pw-cell-actions">
                          @if ((row.status || 'open') === 'open') {
                            <button type="button" class="pw-button pw-button-secondary" [disabled]="busy()" (click)="closePeriod(row.id)">
                              Close
                            </button>
                          }
                          @if (row.status === 'closed') {
                            <button type="button" class="pw-button pw-button-primary" [disabled]="busy()" (click)="publishPeriod(row.id)">
                              Publish
                            </button>
                          }
                        </div>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      <div class="pw-filters">
        <label class="pw-field">
          <span>Result period</span>
          <select [value]="resultPeriodId()" (change)="resultPeriodId.set(($any($event.target)).value); loadCards()">
            <option value="">Select period</option>
            @for (row of periods(); track row.id) {
              <option [value]="row.id">{{ row.name }} ({{ row.status || 'open' }})</option>
            }
          </select>
        </label>
        @if (auth.hasPermission('exams.results.approve')) {
          <button type="button" class="pw-button pw-button-primary" [disabled]="busy() || !draftCardIds().length" (click)="approveCards()">
            Approve drafts ({{ draftCardIds().length }})
          </button>
        }
      </div>

      <div class="pw-result-gallery">
        @for (card of cards(); track card.id) {
          <article class="pw-result-sheet-card" [attr.data-status]="card.status">
            <header>
              <div>
                <p class="pw-kicker">{{ card.periodName || 'Result' }}</p>
                <h3>{{ card.studentName || 'Student' }}</h3>
                <span>{{ card.admissionNumber }}</span>
              </div>
              <div class="pw-result-grade" [attr.data-grade]="card.gradeLabel">
                <strong>{{ card.gradeLabel }}</strong>
                <em>{{ card.averagePercent }}%</em>
              </div>
            </header>
            <ul>
              @for (line of card.lines || []; track line.title) {
                <li>
                  <span>{{ line.title }}</span>
                  <strong>{{ line.scoreMarks }}/{{ line.totalMarks }}</strong>
                  <em>{{ line.percent }}%</em>
                </li>
              }
            </ul>
            <footer>
              <span class="pw-pill" [attr.data-tone]="card.status === 'approved' || card.status === 'issued' ? 'positive' : 'warning'">
                {{ card.status }}
              </span>
              <time>{{ card.issuedAt | date: 'mediumDate' }}</time>
            </footer>
          </article>
        } @empty {
          <div class="pw-empty">
            <strong>No generated results yet</strong>
            <p>Create a period, approve scores, then generate report cards.</p>
          </div>
        }
      </div>
    }

    <pw-modal
      [open]="teachOpen()"
      title="Assign teacher"
      subtitle="Link a staff member to a class subject offering."
      (closed)="teachOpen.set(false)"
    >
      <form class="pw-form" [formGroup]="teachForm" (ngSubmit)="saveTeaching()">
        <label class="pw-field">
          <span>Staff</span>
          <select formControlName="staffUserId">
            <option value="">Select staff</option>
            @for (row of staff(); track row.id) {
              <option [value]="row.id">{{ row.name }}</option>
            }
          </select>
        </label>
        <label class="pw-field">
          <span>Class</span>
          <select formControlName="classId" (change)="onTeachClassChange()">
            <option value="">Select class</option>
            @for (row of classes(); track row.id) {
              <option [value]="row.id">{{ row.name }}</option>
            }
          </select>
        </label>
        <label class="pw-field">
          <span>Subject</span>
          <select formControlName="subjectId">
            <option value="">Select subject</option>
            @for (row of teachSubjects(); track row.subjectId) {
              <option [value]="row.subjectId">{{ row.name }}</option>
            }
          </select>
        </label>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="teachOpen.set(false)">Cancel</button>
          <button type="submit" class="pw-button pw-button-primary" [disabled]="teachForm.invalid || busy()">Save</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="schemeOpen()"
      title="Assessment scheme"
      subtitle="Components and grade bands used for score totals and report cards."
      (closed)="schemeOpen.set(false)"
    >
      <form class="pw-form" [formGroup]="schemeForm" (ngSubmit)="saveScheme()">
        <div class="pw-form-grid">
          <label class="pw-field">
            <span>Code</span>
            <input formControlName="code" placeholder="ca-exam" />
          </label>
          <label class="pw-field">
            <span>Name</span>
            <input formControlName="name" placeholder="CA + Exam" />
          </label>
          <label class="pw-field">
            <span>Pass mark %</span>
            <input type="number" formControlName="passMarkPercent" min="0" max="100" />
          </label>
          <label class="pw-check">
            <input type="checkbox" formControlName="isDefault" />
            <span>Set as default</span>
          </label>
        </div>
        <p class="pw-hint">Default components: CA 40 + Exam 60 with A–F bands. Edit values below.</p>
        <div class="pw-form-grid">
          <label class="pw-field">
            <span>CA max marks</span>
            <input type="number" formControlName="caMax" min="1" />
          </label>
          <label class="pw-field">
            <span>Exam max marks</span>
            <input type="number" formControlName="examMax" min="1" />
          </label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="schemeOpen.set(false)">Cancel</button>
          <button type="submit" class="pw-button pw-button-primary" [disabled]="schemeForm.invalid || busy()">Save scheme</button>
        </div>
      </form>
    </pw-modal>
    </div>
  `,
  styles: [
    `
      .pw-assess-page {
        display: grid;
        gap: 16px;
      }

      .pw-assess-grid {
        display: grid;
        grid-template-columns: minmax(0, 1.1fr) minmax(280px, 0.9fr);
        gap: 16px;
        align-items: start;
      }

      @media (max-width: 960px) {
        .pw-assess-grid {
          grid-template-columns: 1fr;
        }
      }

      .pw-assign-board,
      .pw-assess-teach {
        display: grid;
        gap: 14px;
      }

      .pw-assess-save {
        justify-content: flex-end;
      }

      .pw-subject-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .pw-subject-chip {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 8px 10px;
        border-radius: 999px;
        border: 1px solid var(--pw-border, #e5e7eb);
        background: var(--pw-surface, #fff);
        font-size: 13px;
        cursor: pointer;
      }

      .pw-subject-chip.is-on {
        border-color: color-mix(in srgb, var(--pw-accent) 45%, var(--pw-border));
        background: color-mix(in srgb, var(--pw-accent) 10%, #fff);
      }

      .pw-score-toolbar,
      .pw-result-toolbar {
        display: flex;
        flex-wrap: wrap;
        gap: 10px 14px;
        align-items: end;
        margin-bottom: 12px;
      }

      .pw-score-input {
        width: 4.5rem;
        max-width: 100%;
      }

      .pw-teach-cards {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
        gap: 12px;
      }

      .pw-teach-card {
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 12px;
        align-items: start;
        padding: 14px 16px;
        border-radius: 14px;
        border: 1px solid color-mix(in srgb, var(--pw-border) 88%, transparent);
        background: color-mix(in srgb, var(--pw-surface) 94%, #fff);
      }

      .pw-teach-avatar {
        width: 40px;
        height: 40px;
        border-radius: 999px;
        display: grid;
        place-items: center;
        font-size: 12px;
        font-weight: 700;
        background: color-mix(in srgb, var(--pw-accent) 14%, transparent);
        color: var(--pw-accent-deep, var(--pw-accent));
      }

      .pw-teach-copy {
        display: grid;
        gap: 2px;
        min-width: 0;
      }

      .pw-teach-copy span,
      .pw-teach-copy p {
        margin: 0;
        color: var(--pw-muted, var(--pw-secondary));
        font-size: 12px;
      }

      .pw-scheme-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
        gap: 12px;
      }

      .pw-scheme-card {
        display: grid;
        gap: 8px;
        padding: 16px;
        border-radius: 14px;
        border: 1px solid var(--pw-border, #e5e7eb);
        background: var(--pw-surface, #fff);
      }

      .pw-scheme-card.is-default {
        border-color: color-mix(in srgb, var(--pw-accent) 40%, var(--pw-border));
        box-shadow: inset 3px 0 0 var(--pw-accent);
      }

      .pw-scheme-pass {
        margin: 0;
        color: var(--pw-muted, var(--pw-secondary));
        font-size: 13px;
      }

      .pw-scheme-components {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
    `,
  ],
})
export class AssessmentsPageComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly branches = inject(BranchContextService);
  private readonly fb = inject(FormBuilder);
  private readonly confirm = inject(ConfirmService);

  readonly tab = signal<Tab>('assignments');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly classes = signal<NamedRow[]>([]);
  readonly allSubjects = signal<NamedRow[]>([]);
  readonly staff = signal<NamedRow[]>([]);
  readonly teaching = signal<TeachingAssignment[]>([]);
  readonly classSubjects = signal<ClassSubject[]>([]);
  readonly roster = signal<RosterStudent[]>([]);
  readonly selectedClassId = signal('');
  readonly schemes = signal<AssessmentScheme[]>([]);
  readonly periods = signal<Array<NamedRow & { schemeId?: string | null; status?: string }>>([]);
  readonly scorePeriodClosed = signal(false);
  readonly papers = signal<Array<NamedRow & { title: string; totalMarks: number }>>([]);
  readonly scorePeriodId = signal('');
  readonly scoreClassId = signal('');
  readonly scorePaperId = signal('');
  readonly scoreScheme = signal<AssessmentScheme | null>(null);
  readonly scoreStudents = signal<ScoreStudent[]>([]);
  readonly resultPeriodId = signal('');
  readonly cards = signal<ReportCard[]>([]);
  readonly teachOpen = signal(false);
  readonly schemeOpen = signal(false);
  readonly teachSubjects = signal<ClassSubject[]>([]);

  readonly classSubjectIds = computed(() => new Set(this.classSubjects().map((row) => row.subjectId)));
  readonly draftCardIds = computed(() =>
    this.cards()
      .filter((card) => card.status === 'draft')
      .map((card) => card.id),
  );

  readonly teachForm = this.fb.nonNullable.group({
    staffUserId: ['', Validators.required],
    classId: ['', Validators.required],
    subjectId: ['', Validators.required],
  });

  readonly schemeForm = this.fb.nonNullable.group({
    code: ['ca-exam', [Validators.required, Validators.minLength(2)]],
    name: ['CA + Exam', Validators.required],
    passMarkPercent: [40, [Validators.required, Validators.min(0), Validators.max(100)]],
    isDefault: [true],
    caMax: [40, [Validators.required, Validators.min(1)]],
    examMax: [60, [Validators.required, Validators.min(1)]],
  });

  async ngOnInit() {
    await this.branches.ensureLoaded();
    await this.reloadBase();
  }

  setTab(tab: Tab) {
    this.tab.set(tab);
    this.error.set('');
    this.notice.set('');
    if (tab === 'schemes') {
      void this.loadSchemes();
    }
    if (tab === 'scores') {
      void this.loadScoreLookups();
    }
    if (tab === 'results') {
      void this.loadPeriods();
      void this.loadCards();
    }
  }

  initials(name: string) {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
  }

  statusTone(status: string) {
    if (status === 'approved') return 'positive';
    if (status === 'rejected') return 'danger';
    if (status === 'submitted') return 'warning';
    return undefined;
  }

  async onClassChange(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    this.selectedClassId.set(value);
    if (!value) {
      this.classSubjects.set([]);
      this.roster.set([]);
      return;
    }
    await Promise.all([this.loadClassSubjects(value), this.loadRoster(value)]);
  }

  toggleClassSubject(subjectId: string) {
    const current = new Set(this.classSubjectIds());
    if (current.has(subjectId)) {
      current.delete(subjectId);
    } else {
      current.add(subjectId);
    }
    this.classSubjects.set(
      this.allSubjects()
        .filter((subject) => current.has(subject.id))
        .map((subject) => ({ subjectId: subject.id, code: subject.code ?? '', name: subject.name })),
    );
  }

  async saveClassSubjects() {
    const classId = this.selectedClassId();
    if (!classId) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const rows = await firstValueFrom(
        this.http.put<ClassSubject[]>(`${API_BASE}/tenant/academics/classes/${classId}/subjects`, {
          subjectIds: [...this.classSubjectIds()],
        }),
      );
      this.classSubjects.set(rows);
      this.notice.set('Class subjects saved.');
      await this.loadTeaching();
    } catch (error) {
      this.error.set(this.readError(error));
    } finally {
      this.busy.set(false);
    }
  }

  openTeachModal() {
    this.teachForm.reset({
      staffUserId: '',
      classId: this.selectedClassId(),
      subjectId: '',
    });
    void this.onTeachClassChange();
    this.teachOpen.set(true);
  }

  async onTeachClassChange() {
    const classId = this.teachForm.controls.classId.value;
    if (!classId) {
      this.teachSubjects.set([]);
      return;
    }
    try {
      const rows = await firstValueFrom(
        this.http.get<ClassSubject[]>(`${API_BASE}/tenant/academics/classes/${classId}/subjects`),
      );
      this.teachSubjects.set(rows);
    } catch (error) {
      this.error.set(this.readError(error));
    }
  }

  async saveTeaching() {
    if (this.teachForm.invalid) return;
    const branchId = this.branches.branchId();
    if (!branchId) {
      this.error.set('Select a working branch first.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const value = this.teachForm.getRawValue();
      await firstValueFrom(
        this.http.post(`${API_BASE}/tenant/academics/teaching-assignments`, {
          branchId,
          staffUserId: value.staffUserId,
          classId: value.classId,
          subjectId: value.subjectId,
          status: 'active',
        }),
      );
      this.teachOpen.set(false);
      this.notice.set('Teaching assignment saved.');
      await this.loadTeaching();
    } catch (error) {
      this.error.set(this.readError(error));
    } finally {
      this.busy.set(false);
    }
  }

  openSchemeModal() {
    this.schemeForm.reset({
      code: 'ca-exam',
      name: 'CA + Exam',
      passMarkPercent: 40,
      isDefault: true,
      caMax: 40,
      examMax: 60,
    });
    this.schemeOpen.set(true);
  }

  async saveScheme() {
    if (this.schemeForm.invalid) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const value = this.schemeForm.getRawValue();
      const caMax = Number(value.caMax);
      const examMax = Number(value.examMax);
      const total = caMax + examMax;
      await firstValueFrom(
        this.http.post(`${API_BASE}/tenant/exams/schemes`, {
          branchId: this.branches.branchId(),
          code: value.code,
          name: value.name,
          passMarkPercent: Number(value.passMarkPercent),
          isDefault: value.isDefault,
          status: 'active',
          components: [
            {
              code: 'ca',
              name: 'Continuous assessment',
              maxMarks: caMax,
              weightBps: Math.round((caMax / total) * 10000),
              sortOrder: 1,
            },
            {
              code: 'exam',
              name: 'Examination',
              maxMarks: examMax,
              weightBps: Math.round((examMax / total) * 10000),
              sortOrder: 2,
            },
          ],
          gradeBands: [
            { label: 'A', minPercent: 70, maxPercent: 100, remark: 'Excellent', sortOrder: 1 },
            { label: 'B', minPercent: 60, maxPercent: 69.99, remark: 'Very good', sortOrder: 2 },
            { label: 'C', minPercent: 50, maxPercent: 59.99, remark: 'Credit', sortOrder: 3 },
            { label: 'D', minPercent: 40, maxPercent: 49.99, remark: 'Pass', sortOrder: 4 },
            { label: 'F', minPercent: 0, maxPercent: 39.99, remark: 'Fail', sortOrder: 5 },
          ],
        }),
      );
      this.schemeOpen.set(false);
      this.notice.set('Assessment scheme saved.');
      await this.loadSchemes();
    } catch (error) {
      this.error.set(this.readError(error));
    } finally {
      this.busy.set(false);
    }
  }

  setDraftComponent(index: number, key: 'ca' | 'exam', event: Event) {
    const raw = (event.target as HTMLInputElement).value;
    const value = raw === '' ? null : Number(raw);
    this.scoreStudents.update((rows) =>
      rows.map((row, i) =>
        i === index
          ? {
              ...row,
              draftCa: key === 'ca' ? value : row.draftCa,
              draftExam: key === 'exam' ? value : row.draftExam,
            }
          : row,
      ),
    );
  }

  previewTotal(row: ScoreStudent) {
    const ca = row.draftCa ?? row.componentScores['ca'];
    const exam = row.draftExam ?? row.componentScores['exam'];
    if (ca == null && exam == null) {
      return row.scoreMarks;
    }
    return Number(ca ?? 0) + Number(exam ?? 0);
  }

  toggleScoreSelect(index: number, event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    this.scoreStudents.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, selected: checked } : row)),
    );
  }

  async saveScores() {
    const paperId = this.scorePaperId();
    if (!paperId) return;
    const entries: Array<{ studentId: string; componentScores: Record<string, number> }> = [];
    for (const row of this.scoreStudents()) {
      const ca = row.draftCa ?? row.componentScores['ca'];
      const exam = row.draftExam ?? row.componentScores['exam'];
      if (ca == null && exam == null && row.scoreMarks == null) {
        continue;
      }
      entries.push({
        studentId: row.studentId,
        componentScores: {
          ca: Number(ca ?? 0),
          exam: Number(exam ?? 0),
        },
      });
    }
    if (!entries.length) {
      this.notice.set('No score changes to save.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(
        this.http.post(`${API_BASE}/tenant/exams/results/bulk`, {
          paperId,
          periodId: this.scorePeriodId() || undefined,
          classId: this.scoreClassId() || undefined,
          entries,
        }),
      );
      this.notice.set(`Saved ${entries.length} score draft(s).`);
      await this.loadScoreGrid();
    } catch (error) {
      this.error.set(this.readError(error));
    } finally {
      this.busy.set(false);
    }
  }

  private selectedResultIds() {
    return this.scoreStudents()
      .filter((row) => row.selected && row.resultId)
      .map((row) => row.resultId!) ;
  }

  async submitSelected() {
    const resultIds = this.selectedResultIds();
    if (!resultIds.length) {
      this.notice.set('Select saved draft scores to submit.');
      return;
    }
    const ok = await this.confirm.ask({
      title: 'Submit scores?',
      message: `Submit ${resultIds.length} score(s) for review. You will not be able to edit them while they are submitted.`,
      confirmLabel: 'Submit',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    await this.transition('submit', resultIds);
  }

  async approveSelected() {
    const resultIds = this.selectedResultIds();
    if (!resultIds.length) {
      this.notice.set('Select submitted scores to approve.');
      return;
    }
    const ok = await this.confirm.ask({
      title: 'Approve scores?',
      message: `Approve ${resultIds.length} submitted score(s). This locks them for results.`,
      confirmLabel: 'Approve',
    });
    if (!ok) {
      return;
    }
    await this.transition('approve', resultIds);
  }

  async rejectSelected() {
    const resultIds = this.selectedResultIds();
    if (!resultIds.length) {
      this.notice.set('Select submitted scores to reject.');
      return;
    }
    const ok = await this.confirm.ask({
      title: 'Reject scores?',
      message: `Reject ${resultIds.length} score(s) and send them back for revision.`,
      confirmLabel: 'Reject',
      tone: 'danger',
    });
    if (!ok) {
      return;
    }
    await this.transition('reject', resultIds, 'Please revise scores');
  }

  async generateCards() {
    const periodId = this.resultPeriodId();
    if (!periodId) {
      this.error.set('Select a result period first.');
      return;
    }
    const ok = await this.confirm.ask({
      title: 'Generate results?',
      message: 'Create draft report cards for this period from approved scores.',
      confirmLabel: 'Generate',
    });
    if (!ok) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await firstValueFrom(
        this.http.post<{ count: number }>(`${API_BASE}/tenant/exams/report-cards/generate`, { periodId }),
      );
      this.notice.set(`Generated ${result.count} result sheet(s).`);
      await this.loadCards();
    } catch (error) {
      this.error.set(this.readError(error));
    } finally {
      this.busy.set(false);
    }
  }

  async approveCards() {
    const cardIds = this.draftCardIds();
    if (!cardIds.length) return;
    const ok = await this.confirm.ask({
      title: 'Approve report cards?',
      message: `Approve ${cardIds.length} draft result sheet(s). Approvers cannot be the same staff who generated them.`,
      confirmLabel: 'Approve results',
    });
    if (!ok) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await firstValueFrom(
        this.http.post<{ count: number }>(`${API_BASE}/tenant/exams/report-cards/approve`, { cardIds }),
      );
      this.notice.set(`Approved ${result.count} result sheet(s).`);
      await this.loadCards();
    } catch (error) {
      this.error.set(this.readError(error));
    } finally {
      this.busy.set(false);
    }
  }

  private async transition(kind: 'submit' | 'approve' | 'reject', resultIds: string[], note?: string) {
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(
        this.http.post(`${API_BASE}/tenant/exams/results/${kind}`, { resultIds, note }),
      );
      this.notice.set(`${kind[0].toUpperCase()}${kind.slice(1)}ed ${resultIds.length} result(s).`);
      await this.loadScoreGrid();
    } catch (error) {
      this.error.set(this.readError(error));
    } finally {
      this.busy.set(false);
    }
  }

  private async reloadBase() {
    this.busy.set(true);
    this.error.set('');
    try {
      const branchId = this.branches.branchId() ?? undefined;
      const [classes, subjects, teaching, staff] = await Promise.all([
        firstValueFrom(
          this.http.get<NamedRow[]>(`${API_BASE}/tenant/academics/classes`, {
            params: branchId ? { branchId } : {},
          }),
        ),
        firstValueFrom(this.http.get<NamedRow[]>(`${API_BASE}/tenant/academics/subjects`)),
        firstValueFrom(
          this.http.get<TeachingAssignment[]>(`${API_BASE}/tenant/academics/teaching-assignments`, {
            params: branchId ? { branchId } : {},
          }),
        ),
        firstValueFrom(
          this.http.get<Array<{ id: string; displayName?: string; email: string }>>(
            `${API_BASE}/tenant/hr/staff`,
            { params: branchId ? { branchId } : {} },
          ),
        ),
      ]);
      this.classes.set(classes);
      this.allSubjects.set(subjects);
      this.teaching.set(teaching);
      this.staff.set(
        staff.map((row) => ({
          id: row.id,
          name: row.displayName || row.email,
        })),
      );
    } catch (error) {
      this.error.set(this.readError(error));
    } finally {
      this.busy.set(false);
    }
  }

  private async loadTeaching() {
    const branchId = this.branches.branchId() ?? undefined;
    const teaching = await firstValueFrom(
      this.http.get<TeachingAssignment[]>(`${API_BASE}/tenant/academics/teaching-assignments`, {
        params: branchId ? { branchId } : {},
      }),
    );
    this.teaching.set(teaching);
  }

  private async loadClassSubjects(classId: string) {
    const rows = await firstValueFrom(
      this.http.get<ClassSubject[]>(`${API_BASE}/tenant/academics/classes/${classId}/subjects`),
    );
    this.classSubjects.set(rows);
  }

  private async loadRoster(classId: string) {
    const rows = await firstValueFrom(
      this.http.get<RosterStudent[]>(`${API_BASE}/tenant/academics/classes/${classId}/roster`),
    );
    this.roster.set(rows);
  }

  private async loadSchemes() {
    const branchId = this.branches.branchId() ?? undefined;
    const rows = await firstValueFrom(
      this.http.get<AssessmentScheme[]>(`${API_BASE}/tenant/exams/schemes`, {
        params: branchId ? { branchId } : {},
      }),
    );
    this.schemes.set(rows);
  }

  private async loadPeriods() {
    const branchId = this.branches.branchId() ?? undefined;
    const rows = await firstValueFrom(
      this.http.get<Array<NamedRow & { schemeId?: string | null; status?: string }>>(
        `${API_BASE}/tenant/exams/periods`,
        {
          params: branchId ? { branchId } : {},
        },
      ),
    );
    this.periods.set(rows);
    if (!this.resultPeriodId() && rows[0]) {
      this.resultPeriodId.set(rows[0].id);
    }
    if (!this.scorePeriodId() && rows[0]) {
      this.scorePeriodId.set(rows[0].id);
    }
    this.updateScorePeriodClosed();
  }

  onScorePeriodChange(periodId: string) {
    this.scorePeriodId.set(periodId);
    this.updateScorePeriodClosed();
    void this.loadScoreGrid();
  }

  private updateScorePeriodClosed() {
    const periodId = this.scorePeriodId();
    if (!periodId) {
      this.scorePeriodClosed.set(false);
      return;
    }
    const period = this.periods().find((row) => row.id === periodId);
    this.scorePeriodClosed.set(period ? (period.status ?? 'open') !== 'open' : false);
  }

  async closePeriod(periodId: string) {
    const ok = await this.confirm.ask({
      title: 'Close result period?',
      message: 'Teachers will not be able to enter or change scores for this period.',
      confirmLabel: 'Close period',
    });
    if (!ok) return;
    this.busy.set(true);
    try {
      await firstValueFrom(
        this.http.post(`${API_BASE}/tenant/exams/periods/${periodId}/status`, { status: 'closed' }),
      );
      this.notice.set('Period closed.');
      await this.loadPeriods();
      await this.loadScoreGrid();
    } catch (error) {
      this.error.set(this.readError(error));
    } finally {
      this.busy.set(false);
    }
  }

  async publishPeriod(periodId: string) {
    const ok = await this.confirm.ask({
      title: 'Publish result period?',
      message: 'Published periods are ready for report cards and family visibility workflows.',
      confirmLabel: 'Publish',
    });
    if (!ok) return;
    this.busy.set(true);
    try {
      await firstValueFrom(
        this.http.post(`${API_BASE}/tenant/exams/periods/${periodId}/status`, { status: 'published' }),
      );
      this.notice.set('Period published.');
      await this.loadPeriods();
    } catch (error) {
      this.error.set(this.readError(error));
    } finally {
      this.busy.set(false);
    }
  }

  private async loadScoreLookups() {
    await this.loadPeriods();
    const branchId = this.branches.branchId() ?? undefined;
    const papers = await firstValueFrom(
      this.http.get<Array<{ id: string; title: string; totalMarks: number }>>(
        `${API_BASE}/tenant/exams/papers`,
        { params: branchId ? { branchId } : {} },
      ),
    );
    this.papers.set(papers.map((row) => ({ ...row, name: row.title })));
  }

  async loadScoreGrid() {
    const paperId = this.scorePaperId();
    const classId = this.scoreClassId();
    if (!paperId || !classId) {
      this.scoreStudents.set([]);
      this.scoreScheme.set(null);
      return;
    }
    try {
      const result = await firstValueFrom(
        this.http.get<{
          scheme: AssessmentScheme;
          periodStatus?: string | null;
          students: ScoreStudent[];
        }>(`${API_BASE}/tenant/exams/score-entry`, {
          params: {
            paperId,
            classId,
            ...(this.scorePeriodId() ? { periodId: this.scorePeriodId() } : {}),
          },
        }),
      );
      this.scoreScheme.set(result.scheme);
      if (result.periodStatus) {
        this.scorePeriodClosed.set(result.periodStatus !== 'open');
      } else {
        this.updateScorePeriodClosed();
      }
      this.scoreStudents.set(
        result.students.map((row) => ({
          ...row,
          draftCa: row.componentScores?.['ca'] ?? null,
          draftExam: row.componentScores?.['exam'] ?? null,
          selected: false,
        })),
      );
    } catch (error) {
      this.error.set(this.readError(error));
    }
  }

  async loadCards() {
    const branchId = this.branches.branchId() ?? undefined;
    const periodId = this.resultPeriodId() || undefined;
    try {
      const rows = await firstValueFrom(
        this.http.get<ReportCard[]>(`${API_BASE}/tenant/exams/report-cards`, {
          params: {
            ...(branchId ? { branchId } : {}),
            ...(periodId ? { periodId } : {}),
          },
        }),
      );
      this.cards.set(
        rows.map((row) => ({
          ...row,
          studentName:
            row.studentName ||
            `${(row as { firstName?: string }).firstName ?? ''} ${(row as { lastName?: string }).lastName ?? ''}`.trim(),
        })),
      );
    } catch (error) {
      this.error.set(this.readError(error));
    }
  }

  private readError(error: unknown) {
    const err = error as { error?: { message?: string }; message?: string };
    return err?.error?.message || err?.message || 'Request failed';
  }
}
