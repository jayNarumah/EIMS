import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ConfirmService, IconComponent, ModalComponent, PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { InstitutionProfileService } from './institution-profile.service';
import { BranchContextService } from './branch-context.service';
import { slugifyCode, stableDeviceId } from './form-helpers';

interface ExamPaper {
  id: string;
  title: string;
  totalMarks: number;
  durationMinutes: number;
  status: string;
}

interface LmsCourse {
  id: string;
  code: string;
  title: string;
  status: string;
}

interface HifzRecord {
  id: string;
  studentId: string;
  surahNumber: number;
  ayahFrom: number;
  ayahTo: number;
  status: string;
}

interface OutboxItem {
  id: string;
  channel: string;
  recipient: string;
  subject: string;
  status: string;
}

interface CbtQuestion {
  id: string;
  prompt: string;
  marks: number;
}

interface CbtAttempt {
  attemptId: string;
  serverDeadlineAt: string;
  paper: { id: string; title: string; questions: CbtQuestion[] };
}

interface StudentOption {
  id: string;
  admissionNumber: string;
  firstName: string;
  lastName: string;
}

interface CbtSessionCreated {
  id: string;
  paperId: string;
  paperTitle?: string;
  opensAt: string;
  closesAt: string;
  durationMinutes: number;
}

interface ExamResultRow {
  id: string;
  paperTitle: string;
  studentName: string;
  scoreMarks: number;
  totalMarks: number;
  locked: boolean;
}

interface CbtSessionRow {
  id: string;
  paperTitle: string;
  opensAt: string;
  closesAt: string;
  durationMinutes: number;
  status: string;
}

interface LmsAssignment {
  id: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  title: string;
  dueAt: string | null;
}

interface ResultPeriod {
  id: string;
  code: string;
  name: string;
  status: string;
}

interface ReportCardRow {
  id: string;
  studentName: string;
  averagePercent: number;
  gradeLabel: string;
  issuedAt: string;
}

interface LmsSubmissionRow {
  id: string;
  assignmentTitle: string;
  studentName: string;
  status: string;
  scoreMarks: number | null;
}

type LearningTab = 'hub' | 'virtual' | 'offline';

type LearningModal =
  | 'paper'
  | 'result'
  | 'course'
  | 'assignment'
  | 'hifz'
  | 'comms'
  | 'cbtSession'
  | 'cbtStart'
  | 'notice'
  | 'offline'
  | 'period'
  | null;

interface VirtualSessionRow {
  id: string;
  title: string;
  joinUrl: string;
  startsAt: string;
  endsAt: string;
  courseCode?: string | null;
  courseTitle?: string | null;
}

interface OfflinePackageRow {
  id: string;
  packageCode: string;
  paperTitle: string;
  expiresAt: string;
  syncCount: number;
  expired: boolean;
}

@Component({
  selector: 'pw-learning-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, IconComponent, ModalComponent],
  template: `
    <pw-page-header
      [crumbs]="[
        { label: 'Home', link: '/' },
        { label: 'Learning' }
      ]"
      title="Learning"
      subtitle="Exams, CBT, LMS courses, optional Tahfiz, branded messages, and offline sync."
    />

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    @if (branches.selected(); as branch) {
      <p class="pw-hint" style="margin: 0 6px 12px">
        Working in <strong>{{ branch.name }}</strong>
        @if (branches.hasMultiple()) {
          · switch campus from the sidebar
        }
      </p>
    }

    <nav class="pw-tabs" aria-label="Learning sections">
      <button type="button" class="pw-tab" [class.is-active]="learningTab() === 'hub'" (click)="learningTab.set('hub')">
        Learning hub
      </button>
      @if (canVirtualTab()) {
        <button type="button" class="pw-tab" [class.is-active]="learningTab() === 'virtual'" (click)="learningTab.set('virtual')">
          Virtual class
        </button>
      }
      @if (auth.hasPermission('cbt.offline.manage')) {
        <button type="button" class="pw-tab" [class.is-active]="learningTab() === 'offline'" (click)="learningTab.set('offline')">
          Offline CBT
        </button>
      }
    </nav>

    @if (learningTab() === 'hub') {
    <section class="pw-kpi-grid" aria-label="Learning summary">
      @if (canViewPapers()) {
        <article class="pw-kpi" data-tone="green">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="book" /></span>
            <div class="pw-kpi-copy">
              <span>Exam Papers</span>
              <strong>{{ papers().length }}</strong>
              <em>{{ draftPaperCount() }} in draft</em>
            </div>
          </article>
      }
      @if (canViewResults()) {
        <article class="pw-kpi" data-tone="mint">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="chart" /></span>
            <div class="pw-kpi-copy">
              <span>Results</span>
              <strong>{{ results().length }}</strong>
              <em>{{ lockedResultCount() }} locked</em>
            </div>
          </article>
      }
      @if (canViewCourses()) {
        <article class="pw-kpi" data-tone="gold">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="monitor" /></span>
            <div class="pw-kpi-copy">
              <span>LMS Courses</span>
              <strong>{{ courses().length }}</strong>
              <em>{{ assignments().length }} assignments</em>
            </div>
          </article>
      }
      @if (canViewCbt()) {
        <article class="pw-kpi" data-tone="sky">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="lock" /></span>
            <div class="pw-kpi-copy">
              <span>CBT Sessions</span>
              <strong>{{ cbtSessions().length }}</strong>
              <em>Server-timed</em>
            </div>
          </article>
      }
    </section>

    <div class="pw-filters">
      <label class="pw-search pw-toolbar-grow">
        <pw-icon name="search" />
        <input
          type="search"
          [value]="query()"
          (input)="query.set($any($event.target).value || '')"
          placeholder="Search papers, results, courses, sessions..."
          aria-label="Search learning records"
        />
      </label>
      <select class="pw-filter" [value]="statusFilter()" (change)="statusFilter.set($any($event.target).value)">
        <option value="all">All Status</option>
        @for (status of statusOptions(); track status) {
          <option [value]="status">{{ status }}</option>
        }
      </select>
    </div>

    @if (canViewPapers()) {
      <section class="pw-table-section">
        <header class="pw-table-section-head">
          <div>
            <h2>Exam papers</h2>
            <p>{{ filteredPapers().length }} of {{ papers().length }} papers</p>
          </div>
          @if (auth.hasPermission('exams.papers.manage')) {
            <div class="pw-cell-actions">
              <button type="button" class="pw-button pw-button-primary" (click)="openModal('paper')">Create paper</button>
            </div>
          }
        </header>
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Title</th><th>Marks</th><th>Duration</th><th>Status</th><th></th></tr></thead>
            <tbody>
              @for (paper of filteredPapers(); track paper.id) {
                <tr>
                  <td>{{ paper.title }}</td>
                  <td>{{ paper.totalMarks }}</td>
                  <td>{{ paper.durationMinutes }} min</td>
                  <td><span class="pw-pill" [attr.data-tone]="paper.status === 'published' ? 'positive' : null">{{ paper.status }}</span></td>
                  <td>
                    @if (paper.status === 'draft' && auth.hasPermission('exams.papers.manage')) {
                      <div class="pw-cell-actions">
                        <button type="button" class="pw-button pw-button-secondary" (click)="publishPaper(paper.id)">Publish</button>
                      </div>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="pw-table-empty">No exam papers match these filters.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    @if (canViewResults()) {
      <section class="pw-table-section" id="scores">
        <header class="pw-table-section-head">
          <div>
            <h2>Exam scores</h2>
            <p>{{ filteredResults().length }} of {{ results().length }} results</p>
          </div>
          @if (auth.hasPermission('exams.results.manage')) {
            <div class="pw-cell-actions">
              <button type="button" class="pw-button pw-button-primary" (click)="openModal('result')">Record result</button>
            </div>
          }
        </header>
        @if (lastResult()) {
          <p class="pw-hint">Saved score {{ lastResult()!.scoreMarks }} for {{ lastResult()!.paperTitle }}</p>
        }
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Paper</th><th>Student</th><th>Score</th><th>State</th></tr></thead>
            <tbody>
              @for (row of filteredResults(); track row.id) {
                <tr>
                  <td>{{ row.paperTitle }}</td>
                  <td>{{ row.studentName }}</td>
                  <td>{{ row.scoreMarks }} / {{ row.totalMarks }}</td>
                  <td><span class="pw-pill" [attr.data-tone]="row.locked ? 'positive' : 'warning'">{{ row.locked ? 'Locked' : 'Editable' }}</span></td>
                </tr>
              } @empty {
                <tr><td colspan="4" class="pw-table-empty">No recorded results match these filters.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    @if (auth.hasPermission('exams.report_cards.view') || auth.hasPermission('exams.report_cards.manage')) {
      <section class="pw-table-section">
        <header class="pw-table-section-head">
          <div>
            <h2>Report cards</h2>
            <p>{{ reportCards().length }} issued cards</p>
          </div>
          @if (auth.hasPermission('exams.report_cards.manage')) {
            <div class="pw-cell-actions">
              <button type="button" class="pw-button pw-button-secondary" (click)="openModal('period')">
                New Period
              </button>
              <button
                type="button"
                class="pw-button pw-button-primary"
                (click)="generateReportCards()"
                [disabled]="!selectedPeriodId() || busy()"
              >
                Generate Cards
              </button>
            </div>
          }
        </header>
        @if (resultPeriods().length) {
          <p class="pw-hint">
            Active period
            <select
              [value]="selectedPeriodId()"
              (change)="onPeriodChange($any($event.target).value)"
            >
              @for (period of resultPeriods(); track period.id) {
                <option [value]="period.id">{{ period.name }}</option>
              }
            </select>
          </p>
        }
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Student</th><th>Average</th><th>Grade</th><th>Issued</th></tr></thead>
            <tbody>
              @for (card of reportCards(); track card.id) {
                <tr>
                  <td>{{ card.studentName }}</td>
                  <td>{{ card.averagePercent }}%</td>
                  <td>{{ card.gradeLabel }}</td>
                  <td>{{ formatDate(card.issuedAt) }}</td>
                </tr>
              } @empty {
                <tr><td colspan="4" class="pw-table-empty">No report cards yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    @if (auth.hasPermission('lms.submissions.view') || auth.hasPermission('lms.submissions.manage')) {
      <section class="pw-table-section">
        <header class="pw-table-section-head">
          <div>
            <h2>LMS submissions</h2>
            <p>{{ lmsSubmissions().length }} submissions</p>
          </div>
        </header>
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Assignment</th><th>Student</th><th>Status</th><th>Score</th><th></th></tr></thead>
            <tbody>
              @for (row of lmsSubmissions(); track row.id) {
                <tr>
                  <td>{{ row.assignmentTitle }}</td>
                  <td>{{ row.studentName }}</td>
                  <td>{{ row.status }}</td>
                  <td>{{ row.scoreMarks ?? '—' }}</td>
                  <td>
                    @if (auth.hasPermission('lms.submissions.manage') && row.status !== 'graded') {
                      <button type="button" class="pw-button pw-button-secondary" (click)="gradeSubmission(row.id)">
                        Grade
                      </button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="pw-table-empty">No submissions yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    @if (canViewCourses()) {
      <section class="pw-table-section">
        <header class="pw-table-section-head">
          <div>
            <h2>LMS courses</h2>
            <p>{{ filteredCourses().length }} of {{ courses().length }} courses</p>
          </div>
          @if (auth.hasPermission('lms.courses.manage')) {
            <div class="pw-cell-actions">
              <button type="button" class="pw-button pw-button-primary" (click)="openModal('course')">Create course</button>
            </div>
          }
        </header>
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Code</th><th>Title</th><th>Status</th></tr></thead>
            <tbody>
              @for (course of filteredCourses(); track course.id) {
                <tr>
                  <td>{{ course.code }}</td>
                  <td>{{ course.title }}</td>
                  <td><span class="pw-pill" [attr.data-tone]="course.status === 'active' ? 'positive' : null">{{ course.status }}</span></td>
                </tr>
              } @empty {
                <tr><td colspan="3" class="pw-table-empty">No courses match these filters.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="pw-table-section">
        <header class="pw-table-section-head">
          <div>
            <h2>LMS assignments</h2>
            @if (auth.hasPermission('lms.courses.view')) {
              <p>{{ filteredAssignments().length }} of {{ assignments().length }} assignments</p>
            }
          </div>
          @if (auth.hasPermission('lms.courses.manage')) {
            <div class="pw-cell-actions">
              <button type="button" class="pw-button pw-button-primary" (click)="openModal('assignment')">Create assignment</button>
            </div>
          }
        </header>
        @if (auth.hasPermission('lms.courses.view')) {
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead><tr><th>Assignment</th><th>Course</th><th>Due</th></tr></thead>
              <tbody>
                @for (row of filteredAssignments(); track row.id) {
                  <tr>
                    <td>{{ row.title }}</td>
                    <td>{{ row.courseCode }} · {{ row.courseTitle }}</td>
                    <td>{{ row.dueAt ? formatDate(row.dueAt) : '—' }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="3" class="pw-table-empty">No assignments match these filters.</td></tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    }

    @if (
      institution.islamiyyah() &&
      (auth.hasPermission('islamiyyah.records.view') || auth.hasPermission('islamiyyah.records.manage'))
    ) {
      <section class="pw-table-section pw-islamiyyah-panel" dir="rtl" lang="ar">
        <header class="pw-table-section-head">
          <div>
            <h2>حِفظ · Islamiyyah hifz</h2>
            <p>{{ filteredHifz().length }} of {{ hifz().length }} records · optional programme</p>
          </div>
          @if (auth.hasPermission('islamiyyah.records.manage')) {
            <div class="pw-cell-actions">
              <button type="button" class="pw-button pw-button-primary" (click)="openModal('hifz')">Create hifz</button>
            </div>
          }
        </header>
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Surah</th><th>Ayah range</th><th>Status</th></tr></thead>
            <tbody>
              @for (row of filteredHifz(); track row.id) {
                <tr>
                  <td>Surah {{ row.surahNumber }}</td>
                  <td>{{ row.ayahFrom }}–{{ row.ayahTo }}</td>
                  <td><span class="pw-pill">{{ row.status }}</span></td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="3" class="pw-table-empty">
                    {{ hifz().length ? 'No hifz records match these filters.' : 'Enable Islamiyyah in settings to use Tahfiz records.' }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    @if (auth.hasPermission('comms.send')) {
      <section class="pw-table-section">
        <header class="pw-table-section-head">
          <div>
            <h2>Communications</h2>
            <p>{{ filteredOutbox().length }} of {{ outbox().length }} messages</p>
          </div>
          <div class="pw-cell-actions">
            <button type="button" class="pw-button pw-button-primary" (click)="openModal('comms')">Send comms</button>
          </div>
        </header>
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Subject</th><th>Recipient</th><th>Channel</th><th>Status</th></tr></thead>
            <tbody>
              @for (item of filteredOutbox(); track item.id) {
                <tr>
                  <td>{{ item.subject }}</td>
                  <td>{{ item.recipient }}</td>
                  <td>{{ item.channel }}</td>
                  <td><span class="pw-pill" [attr.data-tone]="item.status === 'sent' ? 'positive' : null">{{ item.status }}</span></td>
                </tr>
              } @empty {
                <tr><td colspan="4" class="pw-table-empty">No messages match these filters.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    @if (canViewCbt()) {
      <section class="pw-table-section">
        <header class="pw-table-section-head">
          <div>
            <h2>CBT sessions</h2>
            <p>{{ filteredCbtSessions().length }} of {{ cbtSessions().length }} sessions</p>
          </div>
          @if (auth.hasPermission('cbt.sessions.manage')) {
            <div class="pw-cell-actions">
              <button type="button" class="pw-button pw-button-primary" (click)="openModal('cbtSession')">Create CBT session</button>
            </div>
          }
        </header>
        @if (lastCbtSession()) {
          <p class="pw-hint">CBT session ready · {{ lastCbtSession()!.paperTitle || 'Exam paper' }} · {{ lastCbtSession()!.durationMinutes }} min</p>
        }
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Paper</th><th>Opens</th><th>Closes</th><th>Duration</th><th>Status</th><th></th></tr></thead>
            <tbody>
              @for (session of filteredCbtSessions(); track session.id) {
                <tr>
                  <td>{{ session.paperTitle }}</td>
                  <td>{{ formatDate(session.opensAt) }}</td>
                  <td>{{ formatDate(session.closesAt) }}</td>
                  <td>{{ session.durationMinutes }} min</td>
                  <td><span class="pw-pill" [attr.data-tone]="session.status === 'open' ? 'positive' : null">{{ session.status }}</span></td>
                  <td>
                    <div class="pw-cell-actions">
                      <button type="button" class="pw-button pw-button-secondary" (click)="selectCbtSession(session.id)">Select</button>
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="pw-table-empty">No CBT sessions match these filters.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    @if (auth.hasPermission('cbt.attempt.take') || auth.hasPermission('cbt.sessions.manage')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>CBT attempt</h2>
          <button type="button" class="pw-button pw-button-primary" (click)="openModal('cbtStart')">Start CBT</button>
        </header>
        @if (cbtAttempt()) {
          <p class="pw-muted">
            Attempt in progress · deadline {{ formatDate(cbtAttempt()!.serverDeadlineAt) }}
          </p>
          <div class="pw-form">
            @for (q of cbtAttempt()!.paper.questions; track q.id) {
              <label class="pw-field">
                <span>{{ q.prompt }}</span>
                <input
                  [value]="cbtAnswers()[q.id] || ''"
                  (input)="setCbtAnswer(q.id, $any($event.target).value)"
                />
              </label>
            }
            <div class="pw-inset">
              <button class="pw-button pw-button-secondary" type="button" (click)="autosaveCbt()" [disabled]="busy()">
                Autosave
              </button>
              <button class="pw-button pw-button-primary" type="button" (click)="submitCbt()" [disabled]="busy()">
                Submit
              </button>
            </div>
          </div>
          @if (cbtScore() !== null) {
            <p class="pw-muted">Score {{ cbtScore() }}</p>
          }
        }
      </section>
    }

    @if (auth.hasPermission('family.notices.publish')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Family notice</h2>
          <button type="button" class="pw-button pw-button-primary" (click)="openModal('notice')">Publish notice</button>
        </header>
      </section>
    }

    @if (auth.hasPermission('offline.sync')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head">
          <h2>Offline sync</h2>
          <button type="button" class="pw-button pw-button-primary" (click)="openModal('offline')">Sync offline</button>
        </header>
        <button type="button" class="pw-button pw-button-secondary" (click)="queueOfflineLocal()">
          Queue offline (IndexedDB)
        </button>
        <button type="button" class="pw-button pw-button-secondary" (click)="flushOfflineLocal()">
          Flush queued
        </button>
        @if (syncResult()) {
          <p class="pw-muted">Accepted {{ syncResult()!.acceptedCount }} · Rejected {{ syncResult()!.rejectedCount }}</p>
        }
      </section>
    }
    }

    @if (learningTab() === 'virtual') {
      <section class="pw-table-section">
        <header class="pw-table-section-head">
          <div>
            <h2>Virtual class sessions</h2>
            <p>{{ virtualSessions().length }} scheduled sessions</p>
          </div>
        </header>
        @if (auth.hasPermission('lms.virtual.manage') && institution.virtualClass()) {
          <section class="pw-form-panel" aria-label="Schedule virtual class">
            <div class="pw-form-panel-head">
              <div>
                <h2>Schedule session</h2>
                <p>Add a join link for a live class (enable virtual class under LMS settings).</p>
              </div>
            </div>
            <form class="pw-form" [formGroup]="virtualForm" (ngSubmit)="createVirtualSession()">
              <div class="pw-form-grid">
                <label class="pw-field pw-span-2">
                  <span>Title</span>
                  <input formControlName="title" />
                </label>
                <label class="pw-field pw-span-2">
                  <span>Join URL</span>
                  <input formControlName="joinUrl" type="url" placeholder="https://meet.example.com/room" />
                </label>
                <label class="pw-field">
                  <span>Starts</span>
                  <input type="datetime-local" formControlName="startsAt" />
                </label>
                <label class="pw-field">
                  <span>Ends</span>
                  <input type="datetime-local" formControlName="endsAt" />
                </label>
                <label class="pw-field pw-span-2">
                  <span>Course (optional)</span>
                  <select formControlName="courseId">
                    <option value="">No linked course</option>
                    @for (course of courses(); track course.id) {
                      <option [value]="course.id">{{ course.code }} · {{ course.title }}</option>
                    }
                  </select>
                </label>
              </div>
              <div class="pw-form-actions">
                <button class="pw-button pw-button-primary" type="submit" [disabled]="virtualForm.invalid || busy()">
                  Schedule
                </button>
              </div>
            </form>
          </section>
        } @else if (auth.hasPermission('lms.virtual.manage')) {
          <p class="pw-hint">Turn on <strong>modules.lms.virtual_class.enabled</strong> in Settings to schedule sessions.</p>
        }
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Title</th><th>Course</th><th>Starts</th><th>Ends</th><th></th></tr></thead>
            <tbody>
              @for (row of virtualSessions(); track row.id) {
                <tr>
                  <td>{{ row.title }}</td>
                  <td>{{ row.courseCode ? row.courseCode + ' · ' + row.courseTitle : '—' }}</td>
                  <td>{{ formatDate(row.startsAt) }}</td>
                  <td>{{ formatDate(row.endsAt) }}</td>
                  <td>
                    <a class="pw-button pw-button-secondary" [href]="row.joinUrl" target="_blank" rel="noopener noreferrer">Join</a>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="pw-table-empty">No virtual sessions yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    @if (learningTab() === 'offline') {
      <section class="pw-table-section">
        <header class="pw-table-section-head">
          <div>
            <h2>Offline CBT packages</h2>
            <p>Exam payloads without correct answers for field devices (INV-09).</p>
          </div>
        </header>
        @if (auth.hasPermission('cbt.offline.manage')) {
          <section class="pw-form-panel" aria-label="Create offline package">
            <div class="pw-form-panel-head">
              <div>
                <h2>Create package</h2>
                <p>Bundle a CBT session paper for download and later sync.</p>
              </div>
            </div>
            <form class="pw-form" [formGroup]="offlinePackageForm" (ngSubmit)="createOfflinePackage()">
              <div class="pw-form-grid">
                <label class="pw-field pw-span-2">
                  <span>CBT session</span>
                  <select formControlName="sessionId">
                    <option value="">Select session</option>
                    @for (session of cbtSessions(); track session.id) {
                      <option [value]="session.id">{{ cbtSessionLabel(session) }}</option>
                    }
                  </select>
                </label>
                <label class="pw-field">
                  <span>Expires</span>
                  <input type="datetime-local" formControlName="expiresAt" />
                </label>
                <label class="pw-field">
                  <span>Package code (optional)</span>
                  <input formControlName="packageCode" placeholder="lab-day-1" />
                </label>
              </div>
              <div class="pw-form-actions">
                <button class="pw-button pw-button-primary" type="submit" [disabled]="offlinePackageForm.invalid || busy()">
                  Create package
                </button>
              </div>
            </form>
          </section>

          <section class="pw-form-panel" aria-label="Sync offline attempt">
            <div class="pw-form-panel-head">
              <div>
                <h2>Sync attempt</h2>
                <p>Upload answers from a device using a unique client receipt.</p>
              </div>
            </div>
            <form class="pw-form" [formGroup]="offlineSyncForm" (ngSubmit)="syncOfflinePackage()">
              <div class="pw-form-grid">
                <label class="pw-field pw-span-2">
                  <span>Package</span>
                  <select formControlName="packageId">
                    <option value="">Select package</option>
                    @for (pkg of offlinePackages(); track pkg.id) {
                      <option [value]="pkg.id">{{ pkg.packageCode }} · {{ pkg.paperTitle }}</option>
                    }
                  </select>
                </label>
                <label class="pw-field">
                  <span>Student</span>
                  <select formControlName="studentId">
                    <option value="">Select student</option>
                    @for (student of students(); track student.id) {
                      <option [value]="student.id">{{ student.admissionNumber }} · {{ student.firstName }} {{ student.lastName }}</option>
                    }
                  </select>
                </label>
                <label class="pw-field">
                  <span>Client receipt</span>
                  <input formControlName="clientReceipt" placeholder="device-uuid-attempt-1" />
                </label>
                <label class="pw-field pw-span-2">
                  <span>Answers JSON</span>
                  <textarea formControlName="answersJson" rows="4" placeholder='{"question-id":"answer"}'></textarea>
                </label>
              </div>
              <div class="pw-form-actions">
                <button class="pw-button pw-button-primary" type="submit" [disabled]="offlineSyncForm.invalid || busy()">
                  Sync
                </button>
              </div>
            </form>
            @if (offlineSyncNotice()) {
              <p class="pw-hint">{{ offlineSyncNotice() }}</p>
            }
          </section>
        }
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Code</th><th>Paper</th><th>Expires</th><th>Syncs</th><th>Status</th></tr></thead>
            <tbody>
              @for (pkg of offlinePackages(); track pkg.id) {
                <tr>
                  <td>{{ pkg.packageCode }}</td>
                  <td>{{ pkg.paperTitle }}</td>
                  <td>{{ formatDate(pkg.expiresAt) }}</td>
                  <td>{{ pkg.syncCount }}</td>
                  <td><span class="pw-pill" [attr.data-tone]="pkg.expired ? 'warning' : 'positive'">{{ pkg.expired ? 'expired' : 'active' }}</span></td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="pw-table-empty">No offline packages yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    <pw-modal [open]="modal() === 'paper'" title="Create paper" subtitle="Draft exam with a starter question." (closed)="closeModal()">
      <form class="pw-form" [formGroup]="paperForm" (ngSubmit)="createPaper()">
        <div class="pw-inset">
          <label class="pw-field"><span>Title</span><input formControlName="title" /></label>
          <label class="pw-field"><span>Total marks</span><input type="number" formControlName="totalMarks" /></label>
          <label class="pw-field"><span>Duration (min)</span><input type="number" formControlName="durationMinutes" /></label>
          <label class="pw-field"><span>Question</span><input formControlName="prompt" /></label>
          <label class="pw-field"><span>Correct answer</span><input formControlName="correctAnswer" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="paperForm.invalid || busy()">Create paper</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="modal() === 'result'" title="Record result" subtitle="Enter score for a student and paper." (closed)="closeModal()">
      <form class="pw-form" [formGroup]="resultForm" (ngSubmit)="recordResult()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Paper</span>
            <select formControlName="paperId">
              <option value="">Select paper</option>
              @for (paper of papers(); track paper.id) {
                <option [value]="paper.id">{{ paper.title }} ({{ paper.totalMarks }} marks)</option>
              }
            </select>
          </label>
          <label class="pw-field">
            <span>Student</span>
            <select formControlName="studentId">
              <option value="">Select student</option>
              @for (student of students(); track student.id) {
                <option [value]="student.id">
                  {{ student.admissionNumber }} · {{ student.firstName }} {{ student.lastName }}
                </option>
              }
            </select>
          </label>
          <label class="pw-field"><span>Score</span><input type="number" formControlName="scoreMarks" /></label>
          <label class="pw-field">
            <span>Lock result</span>
            <select formControlName="lock">
              <option value="false">Keep editable</option>
              <option value="true">Lock</option>
            </select>
          </label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="resultForm.invalid || busy()">Save score</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="modal() === 'course'" title="Create course" subtitle="Branch-scoped LMS course." (closed)="closeModal()">
      <form class="pw-form" [formGroup]="courseForm" (ngSubmit)="createCourse()">
        <div class="pw-inset">
          <label class="pw-field"><span>Title</span><input formControlName="title" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="courseForm.invalid || busy()">Create course</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="modal() === 'assignment'" title="Create assignment" subtitle="Course homework or task." (closed)="closeModal()">
      <form class="pw-form" [formGroup]="assignmentForm" (ngSubmit)="createAssignment()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Course</span>
            <select formControlName="courseId">
              <option value="">Select course</option>
              @for (course of courses(); track course.id) {
                <option [value]="course.id">{{ course.title }}</option>
              }
            </select>
          </label>
          <label class="pw-field"><span>Title</span><input formControlName="title" /></label>
          <label class="pw-field"><span>Due at</span><input type="datetime-local" formControlName="dueAt" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="assignmentForm.invalid || busy()">Create assignment</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="modal() === 'hifz'" title="Create hifz" subtitle="Optional Tahfiz progress record." (closed)="closeModal()">
      <form class="pw-form" [formGroup]="hifzForm" (ngSubmit)="createHifz()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Student</span>
            <select formControlName="studentId">
              <option value="">Select student</option>
              @for (student of students(); track student.id) {
                <option [value]="student.id">
                  {{ student.admissionNumber }} · {{ student.firstName }} {{ student.lastName }}
                </option>
              }
            </select>
          </label>
          <label class="pw-field"><span>Surah</span><input type="number" formControlName="surahNumber" /></label>
          <label class="pw-field"><span>Ayah from</span><input type="number" formControlName="ayahFrom" /></label>
          <label class="pw-field"><span>Ayah to</span><input type="number" formControlName="ayahTo" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="hifzForm.invalid || busy()">Record hifz</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="modal() === 'comms'" title="Send comms" subtitle="School-branded outbound message." (closed)="closeModal()">
      <form class="pw-form" [formGroup]="commsForm" (ngSubmit)="sendComms()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Channel</span>
            <select formControlName="channel">
              <option value="email">Email</option>
              <option value="sms">SMS</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="push">Push</option>
            </select>
          </label>
          <label class="pw-field"><span>Recipient</span><input formControlName="recipient" /></label>
          <label class="pw-field"><span>Subject</span><input formControlName="subject" /></label>
          <label class="pw-field"><span>Body</span><textarea formControlName="bodyText" rows="3"></textarea></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="commsForm.invalid || busy()">Send branded message</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="modal() === 'cbtSession'" title="Create CBT session" subtitle="Server-timed exam window." (closed)="closeModal()">
      <form class="pw-form" [formGroup]="cbtSessionForm" (ngSubmit)="createCbtSession()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Paper</span>
            <select formControlName="paperId">
              <option value="">Select paper</option>
              @for (paper of papers(); track paper.id) {
                <option [value]="paper.id">{{ paper.title }}</option>
              }
            </select>
          </label>
          <label class="pw-field"><span>Opens at</span><input type="datetime-local" formControlName="opensAt" /></label>
          <label class="pw-field"><span>Closes at</span><input type="datetime-local" formControlName="closesAt" /></label>
          <label class="pw-field"><span>Duration (min)</span><input type="number" formControlName="durationMinutes" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="cbtSessionForm.invalid || busy()">Open session</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="modal() === 'cbtStart'" title="Start CBT" subtitle="Begin a server-timed attempt." (closed)="closeModal()">
      <form class="pw-form" [formGroup]="cbtForm" (ngSubmit)="startCbt()">
        <div class="pw-inset">
          <label class="pw-field">
            <span>Session</span>
            <select formControlName="sessionId">
              <option value="">Select session</option>
              @for (session of cbtSessions(); track session.id) {
                <option [value]="session.id">{{ cbtSessionLabel(session) }}</option>
              }
            </select>
          </label>
          <label class="pw-field">
            <span>Student</span>
            <select formControlName="studentId">
              <option value="">Select student</option>
              @for (student of students(); track student.id) {
                <option [value]="student.id">
                  {{ student.admissionNumber }} · {{ student.firstName }} {{ student.lastName }}
                </option>
              }
            </select>
          </label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="cbtForm.invalid || busy()">Start attempt</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="modal() === 'notice'" title="Publish notice" subtitle="Family portal announcement." (closed)="closeModal()">
      <form class="pw-form" [formGroup]="noticeForm" (ngSubmit)="publishNotice()">
        <div class="pw-inset">
          <label class="pw-field"><span>Title</span><input formControlName="title" /></label>
          <label class="pw-field"><span>Body</span><textarea formControlName="bodyText" rows="3"></textarea></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="noticeForm.invalid || busy()">Publish notice</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="modal() === 'offline'" title="Sync offline" subtitle="Validate queued field records." (closed)="closeModal()">
      <form class="pw-form" [formGroup]="offlineForm" (ngSubmit)="syncOffline()">
        <div class="pw-inset">
          <label class="pw-field"><span>Note payload</span><input formControlName="note" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="offlineForm.invalid || busy()">Sync batch</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'period'"
      title="Result period"
      subtitle="Create a grading period for report cards."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="periodForm" (ngSubmit)="createResultPeriod()">
        <div class="pw-inset">
          <label class="pw-field"><span>Name</span><input formControlName="name" (input)="onPeriodNameInput()" /></label>
          <label class="pw-field"><span>Code</span><input formControlName="code" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="periodForm.invalid || busy()">
            Create Period
          </button>
        </div>
      </form>
    </pw-modal>
  `,
})
export class LearningPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);
  readonly institution = inject(InstitutionProfileService);
  readonly branches = inject(BranchContextService);

  readonly papers = signal<ExamPaper[]>([]);
  readonly courses = signal<LmsCourse[]>([]);
  readonly assignments = signal<LmsAssignment[]>([]);
  readonly results = signal<ExamResultRow[]>([]);
  readonly resultPeriods = signal<ResultPeriod[]>([]);
  readonly selectedPeriodId = signal('');
  readonly reportCards = signal<ReportCardRow[]>([]);
  readonly lmsSubmissions = signal<LmsSubmissionRow[]>([]);
  readonly cbtSessions = signal<CbtSessionRow[]>([]);
  readonly hifz = signal<HifzRecord[]>([]);
  readonly outbox = signal<OutboxItem[]>([]);
  readonly students = signal<StudentOption[]>([]);
  readonly cbtAttempt = signal<CbtAttempt | null>(null);
  readonly cbtAnswers = signal<Record<string, string>>({});
  readonly cbtScore = signal<number | null>(null);
  readonly lastResult = signal<{ paperTitle: string; scoreMarks: number } | null>(null);
  readonly lastCbtSession = signal<CbtSessionCreated | null>(null);
  readonly syncResult = signal<{ acceptedCount: number; rejectedCount: number } | null>(null);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly modal = signal<LearningModal>(null);
  readonly learningTab = signal<LearningTab>('hub');
  readonly query = signal('');
  readonly statusFilter = signal('all');
  readonly virtualSessions = signal<VirtualSessionRow[]>([]);
  readonly offlinePackages = signal<OfflinePackageRow[]>([]);
  readonly offlineSyncNotice = signal('');

  readonly canViewPapers = computed(
    () => this.auth.hasPermission('exams.papers.view') || this.auth.hasPermission('exams.papers.manage'),
  );
  readonly canViewResults = computed(
    () => this.auth.hasPermission('exams.results.view') || this.auth.hasPermission('exams.results.manage'),
  );
  readonly canViewCourses = computed(
    () => this.auth.hasPermission('lms.courses.view') || this.auth.hasPermission('lms.courses.manage'),
  );
  readonly canViewCbt = computed(
    () => this.auth.hasPermission('cbt.sessions.view') || this.auth.hasPermission('cbt.sessions.manage'),
  );
  readonly canVirtualTab = computed(
    () =>
      this.institution.lms() &&
      (this.auth.hasPermission('lms.virtual.view') || this.auth.hasPermission('lms.virtual.manage')),
  );

  readonly statusOptions = computed(() => {
    const values = new Set<string>();
    this.papers().forEach((row) => values.add(row.status));
    this.courses().forEach((row) => values.add(row.status));
    this.hifz().forEach((row) => values.add(row.status));
    this.outbox().forEach((row) => values.add(row.status));
    this.cbtSessions().forEach((row) => values.add(row.status));
    this.results().forEach((row) => values.add(row.locked ? 'locked' : 'editable'));
    return Array.from(values).sort();
  });

  readonly draftPaperCount = computed(() => this.papers().filter((row) => row.status === 'draft').length);
  readonly lockedResultCount = computed(() => this.results().filter((row) => row.locked).length);

  readonly filteredPapers = computed(() =>
    this.papers().filter((row) => this.matches(`${row.title}`, row.status)),
  );
  readonly filteredResults = computed(() =>
    this.results().filter((row) =>
      this.matches(`${row.paperTitle} ${row.studentName}`, row.locked ? 'locked' : 'editable'),
    ),
  );
  readonly filteredCourses = computed(() =>
    this.courses().filter((row) => this.matches(`${row.code} ${row.title}`, row.status)),
  );
  readonly filteredAssignments = computed(() =>
    this.assignments().filter((row) =>
      this.matches(`${row.title} ${row.courseCode} ${row.courseTitle}`, null),
    ),
  );
  readonly filteredHifz = computed(() =>
    this.hifz().filter((row) => this.matches(`surah ${row.surahNumber}`, row.status)),
  );
  readonly filteredOutbox = computed(() =>
    this.outbox().filter((row) =>
      this.matches(`${row.subject} ${row.recipient} ${row.channel}`, row.status),
    ),
  );
  readonly filteredCbtSessions = computed(() =>
    this.cbtSessions().filter((row) => this.matches(row.paperTitle, row.status)),
  );

  readonly paperForm = this.fb.nonNullable.group({
    title: ['Midterm', Validators.required],
    totalMarks: [10, Validators.required],
    durationMinutes: [45, Validators.required],
    prompt: ['What is 2+2?', Validators.required],
    correctAnswer: ['4', Validators.required],
  });

  readonly courseForm = this.fb.nonNullable.group({
    title: ['Mathematics', Validators.required],
  });

  readonly assignmentForm = this.fb.nonNullable.group({
    courseId: ['', Validators.required],
    title: ['Homework 1', Validators.required],
    dueAt: [''],
  });

  readonly hifzForm = this.fb.nonNullable.group({
    studentId: ['', Validators.required],
    surahNumber: [1, Validators.required],
    ayahFrom: [1, Validators.required],
    ayahTo: [7, Validators.required],
  });

  readonly commsForm = this.fb.nonNullable.group({
    channel: ['email' as 'email' | 'sms' | 'whatsapp' | 'push', Validators.required],
    recipient: ['parent@example.com', Validators.required],
    subject: ['School update', Validators.required],
    bodyText: ['Hello from the school.', Validators.required],
  });

  readonly offlineForm = this.fb.nonNullable.group({
    note: ['Field note', Validators.required],
  });

  readonly resultForm = this.fb.nonNullable.group({
    paperId: ['', Validators.required],
    studentId: ['', Validators.required],
    scoreMarks: [0, Validators.required],
    lock: ['false', Validators.required],
  });

  readonly cbtSessionForm = this.fb.nonNullable.group({
    paperId: ['', Validators.required],
    opensAt: [this.defaultLocalDateTime(0), Validators.required],
    closesAt: [this.defaultLocalDateTime(2), Validators.required],
    durationMinutes: [45, Validators.required],
  });

  readonly cbtForm = this.fb.nonNullable.group({
    sessionId: ['', Validators.required],
    studentId: ['', Validators.required],
  });

  readonly noticeForm = this.fb.nonNullable.group({
    title: ['School notice', Validators.required],
    bodyText: ['Important update for families.', Validators.required],
  });

  readonly periodForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    code: ['', Validators.required],
  });

  readonly virtualForm = this.fb.nonNullable.group({
    title: ['Live class', Validators.required],
    joinUrl: ['https://', [Validators.required, Validators.pattern(/^https?:\/\/.+/)]],
    startsAt: [this.defaultLocalDateTime(1), Validators.required],
    endsAt: [this.defaultLocalDateTime(2), Validators.required],
    courseId: [''],
  });

  readonly offlinePackageForm = this.fb.nonNullable.group({
    sessionId: ['', Validators.required],
    expiresAt: [this.defaultLocalDateTime(24), Validators.required],
    packageCode: [''],
  });

  readonly offlineSyncForm = this.fb.nonNullable.group({
    packageId: ['', Validators.required],
    studentId: ['', Validators.required],
    clientReceipt: ['', [Validators.required, Validators.minLength(4)]],
    answersJson: ['{}', Validators.required],
  });

  private defaultLocalDateTime(hoursFromNow: number): string {
    const date = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  constructor() {
    effect(() => {
      const branchId = this.branches.branchId();
      if (branchId) {
        this.reload();
      }
    });
  }

  ngOnInit() {
    void this.branches.ensureLoaded();
    void this.institution.refresh();
  }

  openModal(kind: Exclude<LearningModal, null>) {
    this.error.set('');
    this.modal.set(kind);
  }

  closeModal() {
    this.modal.set(null);
  }

  private matches(haystack: string, status: string | null): boolean {
    const wanted = this.statusFilter();
    if (wanted !== 'all' && status !== null && status !== wanted) {
      return false;
    }
    const q = this.query().trim().toLowerCase();
    return !q || haystack.toLowerCase().includes(q);
  }

  formatDate(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return value;
    }
    return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  cbtSessionLabel(session: CbtSessionRow): string {
    const opens = session.opensAt ? this.formatDate(session.opensAt) : '';
    return [session.paperTitle || 'Exam paper', opens].filter(Boolean).join(' · ');
  }

  reload() {
    const branchId = this.branches.branchId();
    if (!branchId) {
      return;
    }
    const params = { branchId };
    if (this.auth.hasPermission('exams.papers.view')) {
      this.http
        .get<ExamPaper[]>(`${API_BASE}/tenant/exams/papers`, { params })
        .subscribe({ next: (rows) => this.papers.set(rows), error: () => this.papers.set([]) });
    }
    if (
      this.auth.hasPermission('exams.results.view') ||
      this.auth.hasPermission('exams.results.manage')
    ) {
      this.http
        .get<ExamResultRow[]>(`${API_BASE}/tenant/exams/results`, { params })
        .subscribe({ next: (rows) => this.results.set(rows), error: () => this.results.set([]) });
    }
    if (this.auth.hasPermission('lms.courses.view')) {
      this.http
        .get<LmsCourse[]>(`${API_BASE}/tenant/lms/courses`, { params })
        .subscribe({ next: (rows) => this.courses.set(rows), error: () => this.courses.set([]) });
      this.http
        .get<LmsAssignment[]>(`${API_BASE}/tenant/lms/assignments`, { params })
        .subscribe({
          next: (rows) => this.assignments.set(rows),
          error: () => this.assignments.set([]),
        });
    }
    if (
      this.auth.hasPermission('cbt.sessions.view') ||
      this.auth.hasPermission('cbt.sessions.manage')
    ) {
      this.http
        .get<CbtSessionRow[]>(`${API_BASE}/tenant/cbt/sessions`, { params })
        .subscribe({
          next: (rows) => this.cbtSessions.set(rows),
          error: () => this.cbtSessions.set([]),
        });
    }
    if (this.auth.hasPermission('islamiyyah.records.view')) {
      this.http
        .get<HifzRecord[]>(`${API_BASE}/tenant/islamiyyah/hifz`, { params })
        .subscribe({
          next: (rows) => this.hifz.set(rows),
          error: () => this.hifz.set([]),
        });
    }
    if (this.auth.hasPermission('comms.send')) {
      this.http
        .get<OutboxItem[]>(`${API_BASE}/tenant/comms/outbox`)
        .subscribe({ next: (rows) => this.outbox.set(rows), error: () => this.outbox.set([]) });
    }
    if (
      this.auth.hasPermission('exams.report_cards.view') ||
      this.auth.hasPermission('exams.report_cards.manage')
    ) {
      this.http
        .get<ResultPeriod[]>(`${API_BASE}/tenant/exams/periods`, { params })
        .subscribe({
          next: (rows) => {
            this.resultPeriods.set(rows);
            if (!this.selectedPeriodId() && rows[0]) {
              this.selectedPeriodId.set(rows[0].id);
            }
            this.loadReportCards();
          },
          error: () => {
            this.resultPeriods.set([]);
            this.reportCards.set([]);
          },
        });
    }
    if (
      this.auth.hasPermission('lms.submissions.view') ||
      this.auth.hasPermission('lms.submissions.manage')
    ) {
      this.http
        .get<LmsSubmissionRow[]>(`${API_BASE}/tenant/lms/submissions`, { params })
        .subscribe({
          next: (rows) => this.lmsSubmissions.set(rows),
          error: () => this.lmsSubmissions.set([]),
        });
    }
    if (
      this.auth.hasPermission('exams.results.manage') ||
      this.auth.hasPermission('cbt.attempt.take') ||
      this.auth.hasPermission('islamiyyah.records.manage') ||
      this.auth.hasPermission('cbt.offline.manage')
    ) {
      this.http
        .get<StudentOption[]>(`${API_BASE}/tenant/students`, { params })
        .subscribe({ next: (rows) => this.students.set(rows), error: () => this.students.set([]) });
    }
    if (this.canVirtualTab()) {
      this.http
        .get<VirtualSessionRow[]>(`${API_BASE}/tenant/lms/virtual-sessions`, { params })
        .subscribe({
          next: (rows) => this.virtualSessions.set(rows),
          error: () => this.virtualSessions.set([]),
        });
    }
    if (this.auth.hasPermission('cbt.offline.manage')) {
      this.http
        .get<OfflinePackageRow[]>(`${API_BASE}/tenant/cbt/offline-packages`, { params })
        .subscribe({
          next: (rows) => this.offlinePackages.set(rows),
          error: () => this.offlinePackages.set([]),
        });
    }
  }

  private localDateTimeToIso(value: string): string {
    return new Date(value).toISOString();
  }

  createVirtualSession() {
    const branchId = this.branches.branchId();
    if (!branchId || this.virtualForm.invalid) {
      return;
    }
    const raw = this.virtualForm.getRawValue();
    this.busy.set(true);
    this.http
      .post<VirtualSessionRow>(`${API_BASE}/tenant/lms/virtual-sessions`, {
        branchId,
        title: raw.title.trim(),
        joinUrl: raw.joinUrl.trim(),
        startsAt: this.localDateTimeToIso(raw.startsAt),
        endsAt: this.localDateTimeToIso(raw.endsAt),
        ...(raw.courseId ? { courseId: raw.courseId } : {}),
      })
      .subscribe({
        next: (row) => {
          this.virtualSessions.update((rows) => [row, ...rows]);
          this.virtualForm.patchValue({
            title: 'Live class',
            startsAt: this.defaultLocalDateTime(1),
            endsAt: this.defaultLocalDateTime(2),
          });
          this.busy.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Could not schedule session');
          this.busy.set(false);
        },
      });
  }

  createOfflinePackage() {
    const branchId = this.branches.branchId();
    if (!branchId || this.offlinePackageForm.invalid) {
      return;
    }
    const raw = this.offlinePackageForm.getRawValue();
    this.busy.set(true);
    this.http
      .post<{ id: string; packageCode: string }>(`${API_BASE}/tenant/cbt/offline-packages`, {
        branchId,
        sessionId: raw.sessionId,
        expiresAt: this.localDateTimeToIso(raw.expiresAt),
        ...(raw.packageCode.trim() ? { packageCode: raw.packageCode.trim() } : {}),
      })
      .subscribe({
        next: () => {
          this.offlinePackageForm.patchValue({
            sessionId: '',
            expiresAt: this.defaultLocalDateTime(24),
            packageCode: '',
          });
          this.reload();
          this.busy.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Could not create package');
          this.busy.set(false);
        },
      });
  }

  syncOfflinePackage() {
    if (this.offlineSyncForm.invalid) {
      return;
    }
    const raw = this.offlineSyncForm.getRawValue();
    let answersJson: Record<string, string> = {};
    try {
      const parsed = JSON.parse(raw.answersJson) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        answersJson = Object.fromEntries(
          Object.entries(parsed as Record<string, unknown>).map(([k, v]) => [k, String(v)]),
        );
      } else {
        this.error.set('Answers must be a JSON object');
        return;
      }
    } catch {
      this.error.set('Answers JSON is invalid');
      return;
    }
    this.busy.set(true);
    this.offlineSyncNotice.set('');
    this.http
      .post<{ attemptId: string; duplicate: boolean }>(`${API_BASE}/tenant/cbt/offline-packages/sync`, {
        packageId: raw.packageId,
        studentId: raw.studentId,
        clientReceipt: raw.clientReceipt.trim(),
        answersJson,
      })
      .subscribe({
        next: (result) => {
          this.offlineSyncNotice.set(
            result.duplicate
              ? `Receipt already synced (attempt ${result.attemptId}).`
              : `Synced attempt ${result.attemptId}.`,
          );
          this.reload();
          this.busy.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Sync failed');
          this.busy.set(false);
        },
      });
  }

  onPeriodNameInput() {
    const name = this.periodForm.controls.name.value;
    if (!this.periodForm.controls.code.dirty) {
      this.periodForm.controls.code.setValue(slugifyCode(name));
    }
  }

  onPeriodChange(periodId: string) {
    this.selectedPeriodId.set(periodId);
    this.loadReportCards();
  }

  loadReportCards() {
    const branchId = this.branches.branchId();
    const periodId = this.selectedPeriodId();
    if (!branchId || !periodId) {
      this.reportCards.set([]);
      return;
    }
    this.http
      .get<ReportCardRow[]>(`${API_BASE}/tenant/exams/report-cards`, {
        params: { branchId, periodId },
      })
      .subscribe({
        next: (rows) => this.reportCards.set(rows),
        error: () => this.reportCards.set([]),
      });
  }

  createResultPeriod() {
    if (this.periodForm.invalid) {
      return;
    }
    const branchId = this.branches.branchId();
    if (!branchId) {
      this.error.set('Select a branch first');
      return;
    }
    const value = this.periodForm.getRawValue();
    this.busy.set(true);
    this.http
      .post<ResultPeriod>(`${API_BASE}/tenant/exams/periods`, {
        branchId,
        name: value.name,
        code: value.code,
      })
      .subscribe({
        next: (period) => {
          this.selectedPeriodId.set(period.id);
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Period create failed');
          this.busy.set(false);
        },
      });
  }

  generateReportCards() {
    const periodId = this.selectedPeriodId();
    if (!periodId) {
      this.error.set('Create or select a result period first');
      return;
    }
    this.busy.set(true);
    this.http
      .post<{ count: number }>(`${API_BASE}/tenant/exams/report-cards/generate`, { periodId })
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          this.loadReportCards();
          if (!result.count) {
            this.error.set('No locked results available for this period');
          }
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Report card generation failed');
          this.busy.set(false);
        },
      });
  }

  gradeSubmission(submissionId: string) {
    const raw = window.prompt('Score marks', '10');
    if (raw == null) {
      return;
    }
    const scoreMarks = Number(raw);
    if (!Number.isFinite(scoreMarks) || scoreMarks < 0) {
      this.error.set('Enter a valid non-negative score');
      return;
    }
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/lms/submissions/${submissionId}/grade`, { scoreMarks })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Grading failed');
          this.busy.set(false);
        },
      });
  }

  recordResult() {
    if (this.resultForm.invalid) {
      return;
    }
    const value = this.resultForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/exams/results`, {
        paperId: value.paperId,
        studentId: value.studentId,
        scoreMarks: Number(value.scoreMarks),
        lock: value.lock === 'true',
      })
      .subscribe({
        next: () => {
          const paperTitle =
            this.papers().find((paper) => paper.id === value.paperId)?.title ?? 'Exam paper';
          this.lastResult.set({ paperTitle, scoreMarks: Number(value.scoreMarks) });
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Score save failed');
          this.busy.set(false);
        },
      });
  }

  createCbtSession() {
    const branchId = this.branches.branchId();
    if (!branchId || this.cbtSessionForm.invalid) {
      return;
    }
    const value = this.cbtSessionForm.getRawValue();
    this.busy.set(true);
    this.http
      .post<CbtSessionCreated>(`${API_BASE}/tenant/cbt/sessions`, {
        paperId: value.paperId,
        branchId,
        opensAt: new Date(value.opensAt).toISOString(),
        closesAt: new Date(value.closesAt).toISOString(),
        durationMinutes: Number(value.durationMinutes),
      })
      .subscribe({
        next: (session) => {
          const paperTitle =
            this.papers().find((paper) => paper.id === value.paperId)?.title ?? 'Exam paper';
          this.lastCbtSession.set({
            ...session,
            paperTitle,
            durationMinutes: Number(value.durationMinutes),
          });
          this.cbtForm.patchValue({ sessionId: session.id });
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'CBT session failed');
          this.busy.set(false);
        },
      });
  }

  selectCbtSession(sessionId: string) {
    this.cbtForm.patchValue({ sessionId });
  }

  createAssignment() {
    if (this.assignmentForm.invalid) {
      return;
    }
    const value = this.assignmentForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/lms/assignments`, {
        courseId: value.courseId,
        title: value.title,
        ...(value.dueAt ? { dueAt: new Date(value.dueAt).toISOString() } : {}),
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Assignment create failed');
          this.busy.set(false);
        },
      });
  }

  createPaper() {
    const branchId = this.branches.branchId();
    if (!branchId || this.paperForm.invalid) {
      return;
    }
    const value = this.paperForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/exams/papers`, {
        branchId,
        title: value.title,
        totalMarks: Number(value.totalMarks),
        durationMinutes: Number(value.durationMinutes),
        questions: [{ prompt: value.prompt, marks: Number(value.totalMarks), correctAnswer: value.correctAnswer }],
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Paper create failed');
          this.busy.set(false);
        },
      });
  }

  publishPaper(paperId: string) {
    this.busy.set(true);
    this.http.post(`${API_BASE}/tenant/exams/papers/${paperId}/publish`, { lock: false }).subscribe({
      next: () => {
        this.busy.set(false);
        this.reload();
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Publish failed');
        this.busy.set(false);
      },
    });
  }

  createCourse() {
    const branchId = this.branches.branchId();
    if (!branchId || this.courseForm.invalid) {
      return;
    }
    const value = this.courseForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/lms/courses`, {
        branchId,
        title: value.title,
        code: slugifyCode(value.title, 'course'),
      })
      .subscribe({
      next: () => {
        this.busy.set(false);
        this.closeModal();
        this.reload();
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Course create failed');
        this.busy.set(false);
      },
    });
  }

  createHifz() {
    const branchId = this.branches.branchId();
    if (!branchId || this.hifzForm.invalid) {
      return;
    }
    const value = this.hifzForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/islamiyyah/hifz`, {
        branchId,
        studentId: value.studentId,
        surahNumber: Number(value.surahNumber),
        ayahFrom: Number(value.ayahFrom),
        ayahTo: Number(value.ayahTo),
        status: 'in_progress',
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Hifz record failed (module may be disabled)');
          this.busy.set(false);
        },
      });
  }

  sendComms() {
    if (this.commsForm.invalid) {
      return;
    }
    const value = this.commsForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/comms/send`, {
        channel: value.channel,
        recipient: value.recipient,
        subject: value.subject,
        bodyText: value.bodyText,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Send failed');
          this.busy.set(false);
        },
      });
  }

  startCbt() {
    if (this.cbtForm.invalid) {
      return;
    }
    const value = this.cbtForm.getRawValue();
    this.busy.set(true);
    this.http
      .post<CbtAttempt>(`${API_BASE}/tenant/cbt/attempts/start`, value)
      .subscribe({
        next: (attempt) => {
          this.cbtAttempt.set(attempt);
          this.cbtScore.set(null);
          const answers: Record<string, string> = {};
          for (const q of attempt.paper.questions) {
            answers[q.id] = '';
          }
          this.cbtAnswers.set(answers);
          this.busy.set(false);
          this.closeModal();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'CBT start failed');
          this.busy.set(false);
        },
      });
  }

  setCbtAnswer(questionId: string, value: string) {
    this.cbtAnswers.update((current) => ({ ...current, [questionId]: value }));
  }

  private answersPayload(): Record<string, string> {
    return this.cbtAnswers();
  }

  autosaveCbt() {
    const attempt = this.cbtAttempt();
    if (!attempt) {
      return;
    }
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/cbt/attempts/${attempt.attemptId}/autosave`, {
        answers: this.answersPayload(),
      })
      .subscribe({
        next: () => this.busy.set(false),
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Autosave failed');
          this.busy.set(false);
        },
      });
  }

  submitCbt() {
    const attempt = this.cbtAttempt();
    if (!attempt) {
      return;
    }
    this.busy.set(true);
    this.http
      .post<{ scoreMarks: number }>(`${API_BASE}/tenant/cbt/attempts/${attempt.attemptId}/submit`, {
        answers: this.answersPayload(),
      })
      .subscribe({
        next: (result) => {
          this.cbtScore.set(result.scoreMarks);
          this.busy.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Submit failed');
          this.busy.set(false);
        },
      });
  }

  publishNotice() {
    if (this.noticeForm.invalid) {
      return;
    }
    const branchId = this.branches.branchId();
    const value = this.noticeForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/family/notices`, {
        branchId: branchId || undefined,
        title: value.title,
        bodyText: value.bodyText,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Notice failed');
          this.busy.set(false);
        },
      });
  }

  async syncOffline() {
    if (this.offlineForm.invalid) {
      return;
    }
    const ok = await this.confirm.ask({
      title: 'Sync offline records?',
      message: 'Queued records will be validated on the server. Finance writes stay rejected offline.',
      confirmLabel: 'Sync now',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    const value = this.offlineForm.getRawValue();
    this.busy.set(true);
    this.http
      .post<{ acceptedCount: number; rejectedCount: number }>(`${API_BASE}/tenant/offline/sync`, {
        deviceId: stableDeviceId(),
        records: [{ type: 'note', payload: { text: value.note }, clientRecordId: `n-${Date.now()}` }],
      })
      .subscribe({
        next: (result) => {
          this.syncResult.set(result);
          this.busy.set(false);
          this.closeModal();
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Sync failed');
          this.busy.set(false);
        },
      });
  }

  async queueOfflineLocal() {
    const value = this.offlineForm.getRawValue();
    const { queueOfflineRecord } = await import('./offline-store');
    await queueOfflineRecord({
      type: 'note',
      payload: { text: value.note },
      clientRecordId: `local-${Date.now()}`,
    });
  }

  async flushOfflineLocal() {
    const ok = await this.confirm.ask({
      title: 'Flush local queue?',
      message: 'Send every queued offline record to the server for validation.',
      confirmLabel: 'Flush queue',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    const { flushOfflineQueue } = await import('./offline-store');
    this.busy.set(true);
    try {
      const result = await flushOfflineQueue(this.http, stableDeviceId());
      this.syncResult.set(result);
    } catch (err: unknown) {
      const message =
        err && typeof err === 'object' && 'error' in err
          ? String((err as { error?: { message?: string } }).error?.message)
          : 'Flush failed';
      this.error.set(message);
    } finally {
      this.busy.set(false);
    }
  }
}
