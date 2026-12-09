import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';

interface BranchSummary {
  id: string;
  name: string;
}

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

@Component({
  selector: 'pw-learning-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent],
  template: `
    <pw-page-header
      brand="Learning"
      title="Exams, LMS & Islamiyyah"
      subtitle="Server-timed CBT, courses, optional Tahfiz records, branded messages, and offline sync validation."
    />

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    <section class="pw-group pw-glass">
      <header class="pw-group-head"><h2>Branch context</h2></header>
      <form class="pw-form" [formGroup]="branchForm">
        <label class="pw-field">
          <span>Branch</span>
          <select formControlName="branchId">
            <option value="">Select branch</option>
            @for (branch of branches(); track branch.id) {
              <option [value]="branch.id">{{ branch.name }}</option>
            }
          </select>
        </label>
      </form>
    </section>

    @if (auth.hasPermission('exams.papers.view') || auth.hasPermission('exams.papers.manage')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head"><h2>Exam papers</h2></header>
        @if (auth.hasPermission('exams.papers.manage')) {
          <form class="pw-form" [formGroup]="paperForm" (ngSubmit)="createPaper()">
            <div class="pw-inset">
              <label class="pw-field"><span>Title</span><input formControlName="title" /></label>
              <label class="pw-field"><span>Total marks</span><input type="number" formControlName="totalMarks" /></label>
              <label class="pw-field"><span>Duration (min)</span><input type="number" formControlName="durationMinutes" /></label>
              <label class="pw-field"><span>Question</span><input formControlName="prompt" /></label>
              <label class="pw-field"><span>Correct answer</span><input formControlName="correctAnswer" /></label>
            </div>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="paperForm.invalid || busy()">
              Create paper
            </button>
          </form>
        }
        <ul class="pw-list">
          @for (paper of papers(); track paper.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ paper.title }}</strong>
                <span>{{ paper.status }} · {{ paper.totalMarks }} marks · {{ paper.durationMinutes }} min</span>
              </div>
              @if (paper.status === 'draft' && auth.hasPermission('exams.papers.manage')) {
                <button type="button" class="pw-button pw-button-secondary" (click)="publishPaper(paper.id)">
                  Publish
                </button>
              }
            </li>
          }
        </ul>
      </section>
    }

    @if (auth.hasPermission('lms.courses.view') || auth.hasPermission('lms.courses.manage')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head"><h2>LMS courses</h2></header>
        @if (auth.hasPermission('lms.courses.manage')) {
          <form class="pw-form" [formGroup]="courseForm" (ngSubmit)="createCourse()">
            <div class="pw-inset">
              <label class="pw-field"><span>Code</span><input formControlName="code" /></label>
              <label class="pw-field"><span>Title</span><input formControlName="title" /></label>
            </div>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="courseForm.invalid || busy()">
              Create course
            </button>
          </form>
        }
        <ul class="pw-list">
          @for (course of courses(); track course.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ course.code }}</strong>
                <span>{{ course.title }} · {{ course.status }}</span>
              </div>
            </li>
          }
        </ul>
      </section>
    }

    @if (auth.hasPermission('islamiyyah.records.view') || auth.hasPermission('islamiyyah.records.manage')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head"><h2>Islamiyyah hifz</h2></header>
        @if (auth.hasPermission('islamiyyah.records.manage')) {
          <form class="pw-form" [formGroup]="hifzForm" (ngSubmit)="createHifz()">
            <div class="pw-inset">
              <label class="pw-field"><span>Student id</span><input formControlName="studentId" /></label>
              <label class="pw-field"><span>Surah</span><input type="number" formControlName="surahNumber" /></label>
              <label class="pw-field"><span>Ayah from</span><input type="number" formControlName="ayahFrom" /></label>
              <label class="pw-field"><span>Ayah to</span><input type="number" formControlName="ayahTo" /></label>
            </div>
            <button class="pw-button pw-button-primary" type="submit" [disabled]="hifzForm.invalid || busy()">
              Record hifz
            </button>
          </form>
        }
        <ul class="pw-list">
          @for (row of hifz(); track row.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>Surah {{ row.surahNumber }}</strong>
                <span>{{ row.ayahFrom }}–{{ row.ayahTo }} · {{ row.status }}</span>
              </div>
            </li>
          } @empty {
            <li class="pw-row"><div class="pw-row-copy"><span>Enable Islamiyyah in settings to use Tahfiz records.</span></div></li>
          }
        </ul>
      </section>
    }

    @if (auth.hasPermission('comms.send')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head"><h2>Communications</h2></header>
        <form class="pw-form" [formGroup]="commsForm" (ngSubmit)="sendComms()">
          <div class="pw-inset">
            <label class="pw-field"><span>Recipient</span><input formControlName="recipient" /></label>
            <label class="pw-field"><span>Subject</span><input formControlName="subject" /></label>
            <label class="pw-field"><span>Body</span><textarea formControlName="bodyText" rows="3"></textarea></label>
          </div>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="commsForm.invalid || busy()">
            Send branded message
          </button>
        </form>
        <ul class="pw-list">
          @for (item of outbox(); track item.id) {
            <li class="pw-row">
              <div class="pw-row-copy">
                <strong>{{ item.subject }}</strong>
                <span>{{ item.recipient }} · {{ item.status }}</span>
              </div>
            </li>
          }
        </ul>
      </section>
    }

    @if (auth.hasPermission('cbt.attempt.take') || auth.hasPermission('cbt.sessions.manage')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head"><h2>CBT attempt</h2></header>
        <form class="pw-form" [formGroup]="cbtForm" (ngSubmit)="startCbt()">
          <div class="pw-inset">
            <label class="pw-field"><span>Session id</span><input formControlName="sessionId" /></label>
            <label class="pw-field"><span>Student id</span><input formControlName="studentId" /></label>
          </div>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="cbtForm.invalid || busy()">
            Start attempt
          </button>
        </form>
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
        <header class="pw-group-head"><h2>Family notice</h2></header>
        <form class="pw-form" [formGroup]="noticeForm" (ngSubmit)="publishNotice()">
          <div class="pw-inset">
            <label class="pw-field"><span>Title</span><input formControlName="title" /></label>
            <label class="pw-field"><span>Body</span><textarea formControlName="bodyText" rows="3"></textarea></label>
          </div>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="noticeForm.invalid || busy()">
            Publish notice
          </button>
        </form>
      </section>
    }

    @if (auth.hasPermission('offline.sync')) {
      <section class="pw-group pw-glass">
        <header class="pw-group-head"><h2>Offline sync</h2></header>
        <form class="pw-form" [formGroup]="offlineForm" (ngSubmit)="syncOffline()">
          <div class="pw-inset">
            <label class="pw-field"><span>Device id</span><input formControlName="deviceId" /></label>
            <label class="pw-field"><span>Note payload</span><input formControlName="note" /></label>
          </div>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="offlineForm.invalid || busy()">
            Sync batch
          </button>
        </form>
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
  `,
})
export class LearningPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly branches = signal<BranchSummary[]>([]);
  readonly papers = signal<ExamPaper[]>([]);
  readonly courses = signal<LmsCourse[]>([]);
  readonly hifz = signal<HifzRecord[]>([]);
  readonly outbox = signal<OutboxItem[]>([]);
  readonly cbtAttempt = signal<CbtAttempt | null>(null);
  readonly cbtAnswers = signal<Record<string, string>>({});
  readonly cbtScore = signal<number | null>(null);
  readonly syncResult = signal<{ acceptedCount: number; rejectedCount: number } | null>(null);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);

  readonly branchForm = this.fb.nonNullable.group({
    branchId: ['', Validators.required],
  });

  readonly paperForm = this.fb.nonNullable.group({
    title: ['Midterm', Validators.required],
    totalMarks: [10, Validators.required],
    durationMinutes: [45, Validators.required],
    prompt: ['What is 2+2?', Validators.required],
    correctAnswer: ['4', Validators.required],
  });

  readonly courseForm = this.fb.nonNullable.group({
    code: ['math-101', Validators.required],
    title: ['Mathematics', Validators.required],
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
    deviceId: ['device-1', Validators.required],
    note: ['Field note', Validators.required],
  });

  readonly cbtForm = this.fb.nonNullable.group({
    sessionId: ['', Validators.required],
    studentId: ['', Validators.required],
  });

  readonly noticeForm = this.fb.nonNullable.group({
    title: ['School notice', Validators.required],
    bodyText: ['Important update for families.', Validators.required],
  });

  ngOnInit() {
    if (this.auth.hasPermission('organization.branches.view')) {
      this.http.get<BranchSummary[]>(`${API_BASE}/tenant/branches`).subscribe({
        next: (rows) => {
          this.branches.set(rows);
          if (rows[0]) {
            this.branchForm.patchValue({ branchId: rows[0].id });
            this.reload();
          }
        },
      });
    }
    this.branchForm.controls.branchId.valueChanges.subscribe(() => this.reload());
  }

  reload() {
    const branchId = this.branchForm.value.branchId;
    if (!branchId) {
      return;
    }
    const params = { branchId };
    if (this.auth.hasPermission('exams.papers.view')) {
      this.http
        .get<ExamPaper[]>(`${API_BASE}/tenant/exams/papers`, { params })
        .subscribe({ next: (rows) => this.papers.set(rows), error: () => this.papers.set([]) });
    }
    if (this.auth.hasPermission('lms.courses.view')) {
      this.http
        .get<LmsCourse[]>(`${API_BASE}/tenant/lms/courses`, { params })
        .subscribe({ next: (rows) => this.courses.set(rows), error: () => this.courses.set([]) });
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
  }

  createPaper() {
    const branchId = this.branchForm.value.branchId;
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
    const branchId = this.branchForm.value.branchId;
    if (!branchId || this.courseForm.invalid) {
      return;
    }
    const value = this.courseForm.getRawValue();
    this.busy.set(true);
    this.http.post(`${API_BASE}/tenant/lms/courses`, { branchId, ...value }).subscribe({
      next: () => {
        this.busy.set(false);
        this.reload();
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Course create failed');
        this.busy.set(false);
      },
    });
  }

  createHifz() {
    const branchId = this.branchForm.value.branchId;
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
    const branchId = this.branchForm.value.branchId;
    const value = this.noticeForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/family/notices`, {
        branchId: branchId || undefined,
        title: value.title,
        bodyText: value.bodyText,
      })
      .subscribe({
        next: () => this.busy.set(false),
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
        deviceId: value.deviceId,
        records: [{ type: 'note', payload: { text: value.note }, clientRecordId: `n-${Date.now()}` }],
      })
      .subscribe({
        next: (result) => {
          this.syncResult.set(result);
          this.busy.set(false);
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
      const result = await flushOfflineQueue(this.http, value.deviceId || 'device-1');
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
