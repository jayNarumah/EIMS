import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { IconComponent, ModalComponent, PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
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
  | null;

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

    <section class="pw-metrics" aria-label="Learning summary">
      @if (canViewPapers()) {
        <article class="pw-metric" data-tone="green">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="book" /></span>
          <span class="pw-metric-label">Exam Papers</span>
          <strong class="pw-metric-value">{{ papers().length }}</strong>
          <span class="pw-metric-hint">{{ draftPaperCount() }} in draft</span>
        </article>
      }
      @if (canViewResults()) {
        <article class="pw-metric" data-tone="mint">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="chart" /></span>
          <span class="pw-metric-label">Results</span>
          <strong class="pw-metric-value">{{ results().length }}</strong>
          <span class="pw-metric-hint">{{ lockedResultCount() }} locked</span>
        </article>
      }
      @if (canViewCourses()) {
        <article class="pw-metric" data-tone="gold">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="monitor" /></span>
          <span class="pw-metric-label">LMS Courses</span>
          <strong class="pw-metric-value">{{ courses().length }}</strong>
          <span class="pw-metric-hint">{{ assignments().length }} assignments</span>
        </article>
      }
      @if (canViewCbt()) {
        <article class="pw-metric" data-tone="blue">
          <span class="pw-glyph" aria-hidden="true"><pw-icon name="lock" /></span>
          <span class="pw-metric-label">CBT Sessions</span>
          <strong class="pw-metric-value">{{ cbtSessions().length }}</strong>
          <span class="pw-metric-hint">Server-timed</span>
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
          <p class="pw-hint">Saved score {{ lastResult()!.scoreMarks }} for paper {{ lastResult()!.paperId }}</p>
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

    @if (auth.hasPermission('islamiyyah.records.view') || auth.hasPermission('islamiyyah.records.manage')) {
      <section class="pw-table-section">
        <header class="pw-table-section-head">
          <div>
            <h2>Islamiyyah hifz</h2>
            <p>{{ filteredHifz().length }} of {{ hifz().length }} records</p>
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
          <p class="pw-hint">Session {{ lastCbtSession()!.id }} ready · {{ lastCbtSession()!.durationMinutes }} min</p>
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
            Attempt {{ cbtAttempt()!.attemptId }} · deadline {{ cbtAttempt()!.serverDeadlineAt }}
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

    <pw-modal [open]="modal() === 'comms'" title="Send comms" subtitle="Tenant-branded outbound message." (closed)="closeModal()">
      <form class="pw-form" [formGroup]="commsForm" (ngSubmit)="sendComms()">
        <div class="pw-inset">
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
  `,
})
export class LearningPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  readonly branches = inject(BranchContextService);

  readonly papers = signal<ExamPaper[]>([]);
  readonly courses = signal<LmsCourse[]>([]);
  readonly assignments = signal<LmsAssignment[]>([]);
  readonly results = signal<ExamResultRow[]>([]);
  readonly cbtSessions = signal<CbtSessionRow[]>([]);
  readonly hifz = signal<HifzRecord[]>([]);
  readonly outbox = signal<OutboxItem[]>([]);
  readonly students = signal<StudentOption[]>([]);
  readonly cbtAttempt = signal<CbtAttempt | null>(null);
  readonly cbtAnswers = signal<Record<string, string>>({});
  readonly cbtScore = signal<number | null>(null);
  readonly lastResult = signal<{ paperId: string; scoreMarks: number } | null>(null);
  readonly lastCbtSession = signal<CbtSessionCreated | null>(null);
  readonly syncResult = signal<{ acceptedCount: number; rejectedCount: number } | null>(null);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly modal = signal<LearningModal>(null);
  readonly query = signal('');
  readonly statusFilter = signal('all');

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
    const opens = session.opensAt ? new Date(session.opensAt).toLocaleString() : '';
    const shortId = session.id.slice(0, 8);
    return [session.paperTitle, opens, shortId].filter(Boolean).join(' · ');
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
      this.auth.hasPermission('exams.results.manage') ||
      this.auth.hasPermission('cbt.attempt.take') ||
      this.auth.hasPermission('islamiyyah.records.manage')
    ) {
      this.http
        .get<StudentOption[]>(`${API_BASE}/tenant/students`, { params })
        .subscribe({ next: (rows) => this.students.set(rows), error: () => this.students.set([]) });
    }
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
          this.lastResult.set({ paperId: value.paperId, scoreMarks: Number(value.scoreMarks) });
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
          this.lastCbtSession.set({
            ...session,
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
        channel: 'email',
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

  syncOffline() {
    if (this.offlineForm.invalid) {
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
    const value = this.offlineForm.getRawValue();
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
