import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { IconComponent, ModalComponent, PageHeaderComponent } from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { BranchContextService } from './branch-context.service';
import { InstitutionProfileService } from './institution-profile.service';
import { slugifyCode } from './form-helpers';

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
  successorSessionId?: string | null;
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
  status: 'active' | 'inactive' | 'archived';
}

/** Optional starters — schools may rename, reorder, or add any other labels. */
const SECTION_STARTERS: ReadonlyArray<{ code: string; name: string; sortOrder: number }> = [
  { code: 'nursery', name: 'Nursery', sortOrder: 10 },
  { code: 'primary', name: 'Primary', sortOrder: 20 },
  { code: 'jss', name: 'Junior Secondary (JSS)', sortOrder: 30 },
  { code: 'ss', name: 'Senior Secondary (SS)', sortOrder: 40 },
];

const TVET_SECTION_STARTERS: ReadonlyArray<{ code: string; name: string; sortOrder: number }> = [
  { code: 'tvet-workshop', name: 'TVET workshop', sortOrder: 50 },
  { code: 'non-formal', name: 'Non-formal programme', sortOrder: 60 },
];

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
  successorGroupId?: string | null;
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

interface PromoteResult {
  promoted: number;
  graduated: number;
  skipped: number;
  classesCreated: number;
  dryRun: boolean;
}

type AcademicModal =
  | 'session'
  | 'term'
  | 'subject'
  | 'classGroup'
  | 'class'
  | 'sessionSuccessor'
  | 'groupSuccessor'
  | 'promote'
  | null;

type SectionEditor = 'closed' | 'create' | 'edit';

type AcademicTab = 'classes' | 'sessions' | 'terms' | 'sections' | 'groups' | 'subjects';

@Component({
  selector: 'pw-academics-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, IconComponent, ModalComponent],
  template: `
    <pw-page-header
      [crumbs]="[
        { label: 'Home', link: '/' },
        { label: 'Academics' }
      ]"
      title="Academic structure"
      subtitle="Sessions, sections, subjects, and branch-scoped classes — names are defined by your institution."
    >
      @if (auth.hasPermission('academics.structure.manage')) {
        <button type="button" class="pw-button pw-button-secondary" (click)="openModal('session')">Session</button>
        <button type="button" class="pw-button pw-button-secondary" (click)="openModal('term')">Term</button>
        <button type="button" class="pw-button pw-button-secondary" (click)="openCreateSection()">Section</button>
        <button type="button" class="pw-button pw-button-secondary" (click)="openModal('subject')">Subject</button>
        <button type="button" class="pw-button pw-button-secondary" (click)="openModal('classGroup')">Class group</button>
      }
      @if (auth.hasPermission('academics.promotion.manage')) {
        <button type="button" class="pw-button pw-button-secondary" (click)="openPromote()">Promote</button>
      }
      @if (auth.hasPermission('academics.classes.manage')) {
        <button type="button" class="pw-button pw-button-primary" (click)="openModal('class')">+ Class</button>
      }
    </pw-page-header>

    @if (error()) {
      <p class="pw-banner" role="alert">{{ error() }}</p>
    }

    <section class="pw-kpi-grid" aria-label="Academic summary">
      <article class="pw-kpi" data-tone="green">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="book" /></span>
            <div class="pw-kpi-copy">
              <span>Classes</span>
              <strong>{{ classes().length }}</strong>
              <em>{{ activeClassCount() }} active</em>
            </div>
          </article>
      <article class="pw-kpi" data-tone="mint">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="home" /></span>
            <div class="pw-kpi-copy">
              <span>Sessions</span>
              <strong>{{ sessions().length }}</strong>
              <em>{{ terms().length }} terms</em>
            </div>
          </article>
      <article class="pw-kpi" data-tone="gold">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="people" /></span>
            <div class="pw-kpi-copy">
              <span>Sections</span>
              <strong>{{ sections().length }}</strong>
              <em>{{ classGroups().length }} class groups</em>
            </div>
          </article>
      <article class="pw-kpi" data-tone="sky">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="chart" /></span>
            <div class="pw-kpi-copy">
              <span>Subjects</span>
              <strong>{{ subjects().length }}</strong>
              <em>Teachable catalogue</em>
            </div>
          </article>
    </section>

    <div class="pw-tabs" role="tablist" aria-label="Academic structure">
      <button type="button" class="pw-tab" [class.is-active]="tab() === 'classes'" (click)="setTab('classes')">Classes</button>
      <button type="button" class="pw-tab" [class.is-active]="tab() === 'sessions'" (click)="setTab('sessions')">Sessions</button>
      <button type="button" class="pw-tab" [class.is-active]="tab() === 'terms'" (click)="setTab('terms')">Terms</button>
      <button type="button" class="pw-tab" [class.is-active]="tab() === 'sections'" (click)="setTab('sections')">Sections</button>
      <button type="button" class="pw-tab" [class.is-active]="tab() === 'groups'" (click)="setTab('groups')">Class groups</button>
      <button type="button" class="pw-tab" [class.is-active]="tab() === 'subjects'" (click)="setTab('subjects')">Subjects</button>
    </div>

    <div class="pw-filters">
      <label class="pw-search pw-toolbar-grow">
        <pw-icon name="search" />
        <input
          type="search"
          [value]="query()"
          (input)="query.set($any($event.target).value || '')"
          [attr.placeholder]="'Search ' + tabLabel() + '...'"
          [attr.aria-label]="'Search ' + tabLabel()"
        />
      </label>
      @if (tab() === 'classes') {
        <select class="pw-filter" [value]="branchFilter()" (change)="branchFilter.set($any($event.target).value)">
          <option value="all">All Branches</option>
          @for (branch of branches(); track branch.id) {
            <option [value]="branch.id">{{ branch.name }}</option>
          }
        </select>
      }
      @if (tab() === 'classes' || tab() === 'terms') {
        <select class="pw-filter" [value]="sessionFilter()" (change)="sessionFilter.set($any($event.target).value)">
          <option value="all">All Sessions</option>
          @for (session of sessions(); track session.id) {
            <option [value]="session.id">{{ session.name }}</option>
          }
        </select>
      }
      @if (tab() === 'classes' || tab() === 'groups') {
        <select class="pw-filter" [value]="sectionFilter()" (change)="sectionFilter.set($any($event.target).value)">
          <option value="all">All Sections</option>
          @for (section of sections(); track section.id) {
            <option [value]="section.id">{{ section.name }}</option>
          }
        </select>
      }
      @if (tab() === 'classes' || tab() === 'sessions' || tab() === 'terms' || tab() === 'sections') {
        <select class="pw-filter" [value]="statusFilter()" (change)="statusFilter.set($any($event.target).value)">
          <option value="all">All Status</option>
          @for (status of statusOptions(); track status) {
            <option [value]="status">{{ status }}</option>
          }
        </select>
      }
    </div>

    @switch (tab()) {
      @case ('classes') {
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Class</th><th>Code</th><th>Branch</th><th>Session</th><th>Section</th><th>Status</th></tr></thead>
            <tbody>
              @for (klass of filteredClasses(); track klass.id) {
                <tr>
                  <td>{{ klass.name }}</td>
                  <td>{{ klass.code }}</td>
                  <td>{{ branchLabel(klass.branchId) }}</td>
                  <td>{{ sessionLabel(klass.sessionId) }}</td>
                  <td>{{ sectionLabel(klass.sectionId) }}</td>
                  <td><span class="pw-pill" [attr.data-tone]="klass.status === 'active' ? 'positive' : null">{{ klass.status }}</span></td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="pw-table-empty">No classes match these filters.</td></tr>
              }
            </tbody>
          </table>
        </div>
        <div class="pw-pagination"><span>Showing {{ filteredClasses().length }} of {{ classes().length }} classes</span></div>
      }
      @case ('sessions') {
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Session</th><th>Code</th><th>Starts</th><th>Ends</th><th>Next session</th><th>Status</th><th></th></tr></thead>
            <tbody>
              @for (session of filteredSessions(); track session.id) {
                <tr>
                  <td>{{ session.name }}</td>
                  <td>{{ session.code }}</td>
                  <td>{{ session.startsOn }}</td>
                  <td>{{ session.endsOn }}</td>
                  <td>{{ session.successorSessionId ? sessionLabel(session.successorSessionId) : '—' }}</td>
                  <td><span class="pw-pill" [attr.data-tone]="session.status === 'active' ? 'positive' : null">{{ session.status }}</span></td>
                  <td>
                    @if (auth.hasPermission('academics.structure.manage')) {
                      <div class="pw-cell-actions">
                        <button type="button" class="pw-button pw-button-secondary" (click)="openSessionSuccessor(session)">Successor</button>
                      </div>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="7" class="pw-table-empty">No sessions match these filters.</td></tr>
              }
            </tbody>
          </table>
        </div>
        <div class="pw-pagination"><span>Showing {{ filteredSessions().length }} of {{ sessions().length }} sessions</span></div>
      }
      @case ('terms') {
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Term</th><th>Code</th><th>Session</th><th>Starts</th><th>Ends</th><th>Status</th></tr></thead>
            <tbody>
              @for (term of filteredTerms(); track term.id) {
                <tr>
                  <td>{{ term.name }}</td>
                  <td>{{ term.code }}</td>
                  <td>{{ sessionLabel(term.sessionId) }}</td>
                  <td>{{ term.startsOn }}</td>
                  <td>{{ term.endsOn }}</td>
                  <td><span class="pw-pill" [attr.data-tone]="term.status === 'active' ? 'positive' : null">{{ term.status }}</span></td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="pw-table-empty">No terms match these filters.</td></tr>
              }
            </tbody>
          </table>
        </div>
        <div class="pw-pagination"><span>Showing {{ filteredTerms().length }} of {{ terms().length }} terms</span></div>
      }
      @case ('sections') {
        @if (auth.hasPermission('academics.structure.manage') && missingSectionStarters().length) {
          <section class="pw-form-panel" aria-label="Suggested sections">
            <div class="pw-form-panel-head">
              <div>
                <h2>Suggested school levels</h2>
                <p>Add Nursery, Primary, JSS or SS when your institution uses them. Labels stay editable.</p>
              </div>
              <button
                type="button"
                class="pw-button pw-button-secondary"
                [disabled]="busy()"
                (click)="addMissingSectionStarters()"
              >
                Add all missing
              </button>
            </div>
            <div class="pw-cell-actions">
              @for (starter of missingSectionStarters(); track starter.code) {
                <button
                  type="button"
                  class="pw-button pw-button-secondary"
                  [disabled]="busy()"
                  (click)="addSectionStarter(starter)"
                >
                  + {{ starter.name }}
                </button>
              }
            </div>
          </section>
        }

        @if (sectionEditor() !== 'closed') {
          <section class="pw-form-panel" aria-label="Section form">
            <div class="pw-form-panel-head">
              <div>
                <h2>{{ sectionEditor() === 'edit' ? 'Edit section' : 'New section' }}</h2>
                <p>
                  {{
                    sectionEditor() === 'edit'
                      ? 'Rename, reorder or change status. The system code stays fixed.'
                      : 'Define a school level such as Nursery, Primary, JSS or SS — or any label your school uses.'
                  }}
                </p>
              </div>
              <button type="button" class="pw-button pw-button-secondary" (click)="closeSectionEditor()">Cancel</button>
            </div>
            <form class="pw-form" [formGroup]="sectionForm" (ngSubmit)="saveSection()">
              <fieldset class="pw-form-section">
                <legend>Details</legend>
                <div class="pw-form-grid">
                  <label class="pw-field pw-span-2">
                    <span>Name</span>
                    <input formControlName="name" autocomplete="off" placeholder="e.g. Nursery, Primary, JSS, SS" />
                  </label>
                  <label class="pw-field">
                    <span>Display order</span>
                    <input type="number" formControlName="sortOrder" min="0" step="1" />
                  </label>
                  @if (sectionEditor() === 'edit') {
                    <label class="pw-field">
                      <span>Status</span>
                      <select formControlName="status">
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                        <option value="archived">Archived</option>
                      </select>
                    </label>
                    <p class="pw-hint pw-span-2">Code: <strong>{{ editingSectionCode() }}</strong></p>
                  }
                </div>
              </fieldset>
              <div class="pw-form-actions">
                <button type="button" class="pw-button pw-button-secondary" (click)="closeSectionEditor()">Cancel</button>
                <button class="pw-button pw-button-primary" type="submit" [disabled]="sectionForm.invalid || busy()">
                  {{ sectionEditor() === 'edit' ? 'Save section' : 'Create section' }}
                </button>
              </div>
            </form>
          </section>
        } @else if (auth.hasPermission('academics.structure.manage')) {
          <div class="pw-cell-actions" style="margin-bottom: 12px">
            <button type="button" class="pw-button pw-button-primary" (click)="openCreateSection()">+ New section</button>
          </div>
        }

        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead>
              <tr>
                <th>Section</th>
                <th>Code</th>
                <th>Order</th>
                <th>Status</th>
                <th>Class groups</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (section of filteredSections(); track section.id) {
                <tr>
                  <td>{{ section.name }}</td>
                  <td>{{ section.code }}</td>
                  <td>{{ section.sortOrder }}</td>
                  <td><span class="pw-pill" [attr.data-tone]="sectionStatusTone(section.status)">{{ section.status }}</span></td>
                  <td>{{ groupCountForSection(section.id) }}</td>
                  <td>
                    @if (auth.hasPermission('academics.structure.manage')) {
                      <div class="pw-cell-actions">
                        <button type="button" class="pw-button pw-button-secondary" (click)="openEditSection(section)">
                          Edit
                        </button>
                        @if (section.status === 'active') {
                          <button
                            type="button"
                            class="pw-button pw-button-secondary"
                            [disabled]="busy()"
                            (click)="setSectionStatus(section, 'inactive')"
                          >
                            Deactivate
                          </button>
                        } @else if (section.status !== 'archived') {
                          <button
                            type="button"
                            class="pw-button pw-button-secondary"
                            [disabled]="busy()"
                            (click)="setSectionStatus(section, 'active')"
                          >
                            Activate
                          </button>
                        }
                      </div>
                    }
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="6" class="pw-table-empty">
                    {{
                      sections().length
                        ? 'No sections match these filters.'
                        : 'No sections yet. Add Nursery, Primary, JSS, SS, or create your own labels.'
                    }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <div class="pw-pagination"><span>Showing {{ filteredSections().length }} of {{ sections().length }} sections</span></div>
      }
      @case ('groups') {
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Class group</th><th>Code</th><th>Section</th><th>Promotes to</th><th></th></tr></thead>
            <tbody>
              @for (group of filteredGroups(); track group.id) {
                <tr>
                  <td>{{ group.name }}</td>
                  <td>{{ group.code }}</td>
                  <td>{{ sectionLabel(group.sectionId) }}</td>
                  <td>
                    @if (group.successorGroupId) {
                      {{ groupLabel(group.successorGroupId) }}
                    } @else {
                      <span class="pw-pill">terminal</span>
                    }
                  </td>
                  <td>
                    @if (auth.hasPermission('academics.structure.manage')) {
                      <div class="pw-cell-actions">
                        <button type="button" class="pw-button pw-button-secondary" (click)="openGroupSuccessor(group)">Successor</button>
                      </div>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="pw-table-empty">No class groups match these filters.</td></tr>
              }
            </tbody>
          </table>
        </div>
        <div class="pw-pagination"><span>Showing {{ filteredGroups().length }} of {{ classGroups().length }} class groups</span></div>
      }
      @case ('subjects') {
        <div class="pw-table-wrap">
          <table class="pw-table">
            <thead><tr><th>Subject</th><th>Code</th></tr></thead>
            <tbody>
              @for (subject of filteredSubjects(); track subject.id) {
                <tr><td>{{ subject.name }}</td><td>{{ subject.code }}</td></tr>
              } @empty {
                <tr><td colspan="2" class="pw-table-empty">No subjects match these filters.</td></tr>
              }
            </tbody>
          </table>
        </div>
        <div class="pw-pagination"><span>Showing {{ filteredSubjects().length }} of {{ subjects().length }} subjects</span></div>
      }
    }

    <pw-modal [open]="modal() === 'session'" title="New session" subtitle="Define an academic year." (closed)="closeModal()">
      <form class="pw-form" [formGroup]="sessionForm" (ngSubmit)="createSession()">
        <div class="pw-inset">
          <label class="pw-field"><span>Name</span><input formControlName="name" placeholder="2026/2027 Academic Year" /></label>
          <label class="pw-field"><span>Starts</span><input type="date" formControlName="startsOn" /></label>
          <label class="pw-field"><span>Ends</span><input type="date" formControlName="endsOn" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="sessionForm.invalid || busy()">Create session</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="modal() === 'term'" title="New term" subtitle="Add a term within a session." (closed)="closeModal()">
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
          <label class="pw-field"><span>Name</span><input formControlName="name" placeholder="First Term" /></label>
          <label class="pw-field"><span>Starts</span><input type="date" formControlName="startsOn" /></label>
          <label class="pw-field"><span>Ends</span><input type="date" formControlName="endsOn" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="termForm.invalid || busy()">Create term</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="modal() === 'subject'" title="New subject" subtitle="Add a teachable subject." (closed)="closeModal()">
      <form class="pw-form" [formGroup]="subjectForm" (ngSubmit)="createSubject()">
        <div class="pw-inset">
          <label class="pw-field"><span>Name</span><input formControlName="name" placeholder="Mathematics" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="subjectForm.invalid || busy()">Create subject</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="modal() === 'classGroup'" title="New class group" subtitle="Group classes under a section." (closed)="closeModal()">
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
          <label class="pw-field"><span>Name</span><input formControlName="name" /></label>
          <label class="pw-field">
            <span>Successor group</span>
            <select formControlName="successorGroupId">
              <option value="">None (terminal / graduate)</option>
              @for (group of successorGroupOptions(); track group.id) {
                <option [value]="group.id">{{ group.name }}</option>
              }
            </select>
          </label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="classGroupForm.invalid || busy()">Create class group</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal [open]="modal() === 'class'" title="New class" subtitle="Create a branch-scoped class." (closed)="closeModal()">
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
          <label class="pw-field"><span>Name</span><input formControlName="name" placeholder="Your class name" /></label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="classForm.invalid || busy()">Create class</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'sessionSuccessor'"
      title="Session successor"
      subtitle="Link the next academic year for rollover."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="sessionSuccessorForm" (ngSubmit)="saveSessionSuccessor()">
        <div class="pw-inset">
          <p class="pw-hint">{{ sessionLabel(editingSessionId()) }}</p>
          <label class="pw-field">
            <span>Next session</span>
            <select formControlName="successorSessionId">
              <option value="">None</option>
              @for (session of sessions(); track session.id) {
                @if (session.id !== editingSessionId()) {
                  <option [value]="session.id">{{ session.name }}</option>
                }
              }
            </select>
          </label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="busy()">Save successor</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'groupSuccessor'"
      title="Class group successor"
      subtitle="Students promote into this group in the next session."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="groupSuccessorForm" (ngSubmit)="saveGroupSuccessor()">
        <div class="pw-inset">
          <p class="pw-hint">{{ groupLabel(editingGroupId()) }}</p>
          <label class="pw-field">
            <span>Next class group</span>
            <select formControlName="successorGroupId">
              <option value="">None (terminal / graduate)</option>
              @for (group of editingGroupSuccessorOptions(); track group.id) {
                <option [value]="group.id">{{ group.name }}</option>
              }
            </select>
          </label>
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="busy()">Save successor</button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'promote'"
      title="Promote enrolments"
      subtitle="Move active students along class-group successors into the next session."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="promoteForm" (ngSubmit)="runPromote(false)">
        <div class="pw-inset">
          <label class="pw-field">
            <span>From session</span>
            <select formControlName="fromSessionId">
              <option value="">Select session</option>
              @for (session of sessions(); track session.id) {
                <option [value]="session.id">{{ session.name }}</option>
              }
            </select>
          </label>
          <label class="pw-field">
            <span>To session</span>
            <select formControlName="toSessionId">
              <option value="">Select session</option>
              @for (session of sessions(); track session.id) {
                <option [value]="session.id">{{ session.name }}</option>
              }
            </select>
          </label>
          <label class="pw-field">
            <span>Branch (optional)</span>
            <select formControlName="branchId">
              <option value="">All accessible branches</option>
              @for (branch of branches(); track branch.id) {
                <option [value]="branch.id">{{ branch.name }}</option>
              }
            </select>
          </label>
          @if (promoteResult(); as result) {
            <p class="pw-hint">
              {{ result.dryRun ? 'Preview' : 'Done' }}:
              {{ result.promoted }} promoted ·
              {{ result.graduated }} graduated ·
              {{ result.skipped }} skipped ·
              {{ result.classesCreated }} classes created
            </p>
          }
        </div>
        <div class="pw-modal-actions">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Close</button>
          <button type="button" class="pw-button pw-button-secondary" [disabled]="promoteForm.invalid || busy()" (click)="runPromote(true)">
            Preview
          </button>
          <button class="pw-button pw-button-primary" type="submit" [disabled]="promoteForm.invalid || busy()">
            Promote
          </button>
        </div>
      </form>
    </pw-modal>
  `,
})
export class AcademicsPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  readonly institution = inject(InstitutionProfileService);
  private readonly branchContext = inject(BranchContextService);

  readonly branches = signal<BranchSummary[]>([]);
  readonly sessions = signal<SessionSummary[]>([]);
  readonly terms = signal<TermSummary[]>([]);
  readonly sections = signal<SectionSummary[]>([]);
  readonly classGroups = signal<ClassGroupSummary[]>([]);
  readonly subjects = signal<SubjectSummary[]>([]);
  readonly classes = signal<ClassSummary[]>([]);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly modal = signal<AcademicModal>(null);
  readonly editingSessionId = signal('');
  readonly editingGroupId = signal('');
  readonly editingSectionId = signal('');
  readonly editingSectionCode = signal('');
  readonly sectionEditor = signal<SectionEditor>('closed');
  readonly promoteResult = signal<PromoteResult | null>(null);
  readonly tab = signal<AcademicTab>('classes');
  readonly query = signal('');
  readonly branchFilter = signal('all');
  readonly sessionFilter = signal('all');
  readonly sectionFilter = signal('all');
  readonly statusFilter = signal('all');

  readonly statusOptions = computed(() => {
    const source =
      this.tab() === 'sessions'
        ? this.sessions()
        : this.tab() === 'terms'
          ? this.terms()
          : this.tab() === 'sections'
            ? this.sections()
            : this.classes();
    return Array.from(new Set(source.map((row) => row.status))).sort();
  });

  readonly missingSectionStarters = computed(() => {
    const rows = this.sections();
    const covered = (starter: (typeof SECTION_STARTERS)[number]) =>
      rows.some((section) => {
        const code = section.code.toLowerCase();
        const name = section.name.trim().toLowerCase();
        if (code === starter.code || name === starter.name.toLowerCase()) {
          return true;
        }
        if (starter.code === 'jss') {
          return code === 'jss' || name.includes('junior secondary') || name === 'jss';
        }
        if (starter.code === 'ss') {
          return code === 'ss' || code === 'sss' || name.includes('senior secondary');
        }
        return false;
      });
    const starters = this.institution.tvet()
      ? [...SECTION_STARTERS, ...TVET_SECTION_STARTERS]
      : [...SECTION_STARTERS];
    return starters.filter((starter) => !covered(starter));
  });

  readonly filteredClasses = computed(() => {
    const q = this.query().trim().toLowerCase();
    const branch = this.branchFilter();
    const session = this.sessionFilter();
    const section = this.sectionFilter();
    const status = this.statusFilter();
    return this.classes().filter((klass) => {
      if (branch !== 'all' && klass.branchId !== branch) {
        return false;
      }
      if (session !== 'all' && klass.sessionId !== session) {
        return false;
      }
      if (section !== 'all' && klass.sectionId !== section) {
        return false;
      }
      if (status !== 'all' && klass.status !== status) {
        return false;
      }
      return !q || `${klass.name} ${klass.code}`.toLowerCase().includes(q);
    });
  });

  readonly filteredSessions = computed(() => {
    const q = this.query().trim().toLowerCase();
    const status = this.statusFilter();
    return this.sessions().filter(
      (session) =>
        (status === 'all' || session.status === status) &&
        (!q || `${session.name} ${session.code}`.toLowerCase().includes(q)),
    );
  });

  readonly filteredTerms = computed(() => {
    const q = this.query().trim().toLowerCase();
    const session = this.sessionFilter();
    const status = this.statusFilter();
    return this.terms().filter(
      (term) =>
        (session === 'all' || term.sessionId === session) &&
        (status === 'all' || term.status === status) &&
        (!q || `${term.name} ${term.code}`.toLowerCase().includes(q)),
    );
  });

  readonly filteredSections = computed(() => {
    const q = this.query().trim().toLowerCase();
    const status = this.statusFilter();
    return this.sections().filter(
      (section) =>
        (status === 'all' || section.status === status) &&
        (!q || `${section.name} ${section.code}`.toLowerCase().includes(q)),
    );
  });

  readonly filteredGroups = computed(() => {
    const q = this.query().trim().toLowerCase();
    const section = this.sectionFilter();
    return this.classGroups().filter(
      (group) =>
        (section === 'all' || group.sectionId === section) &&
        (!q || `${group.name} ${group.code}`.toLowerCase().includes(q)),
    );
  });

  readonly filteredSubjects = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.subjects().filter(
      (subject) => !q || `${subject.name} ${subject.code}`.toLowerCase().includes(q),
    );
  });

  readonly sessionForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    startsOn: ['', Validators.required],
    endsOn: ['', Validators.required],
  });

  readonly termForm = this.fb.nonNullable.group({
    sessionId: ['', Validators.required],
    name: ['', Validators.required],
    startsOn: ['', Validators.required],
    endsOn: ['', Validators.required],
  });

  readonly sectionForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    sortOrder: [10, Validators.required],
    status: this.fb.nonNullable.control<'active' | 'inactive' | 'archived'>('active'),
  });

  readonly subjectForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
  });

  readonly classGroupForm = this.fb.nonNullable.group({
    sectionId: ['', Validators.required],
    name: ['', Validators.required],
    successorGroupId: [''],
  });

  readonly classForm = this.fb.nonNullable.group({
    branchId: ['', Validators.required],
    sessionId: ['', Validators.required],
    sectionId: ['', Validators.required],
    name: ['', Validators.required],
  });

  readonly sessionSuccessorForm = this.fb.nonNullable.group({
    successorSessionId: [''],
  });

  readonly groupSuccessorForm = this.fb.nonNullable.group({
    successorGroupId: [''],
  });

  readonly promoteForm = this.fb.nonNullable.group({
    fromSessionId: ['', Validators.required],
    toSessionId: ['', Validators.required],
    branchId: [''],
  });

  readonly successorGroupOptions = computed(() => {
    const sectionId = this.classGroupForm.controls.sectionId.value;
    if (!sectionId) {
      return [];
    }
    return this.classGroups().filter((group) => group.sectionId === sectionId);
  });

  readonly editingGroupSuccessorOptions = computed(() => {
    const groupId = this.editingGroupId();
    const current = this.classGroups().find((group) => group.id === groupId);
    if (!current) {
      return [];
    }
    return this.classGroups().filter(
      (group) => group.sectionId === current.sectionId && group.id !== groupId,
    );
  });

  ngOnInit() {
    this.reload();
  }

  openModal(kind: Exclude<AcademicModal, null>) {
    this.error.set('');
    this.promoteResult.set(null);
    this.modal.set(kind);
  }

  closeModal() {
    this.modal.set(null);
    this.editingSessionId.set('');
    this.editingGroupId.set('');
  }

  setTab(tab: AcademicTab) {
    this.tab.set(tab);
    this.query.set('');
    this.statusFilter.set('all');
  }

  tabLabel() {
    const labels: Record<AcademicTab, string> = {
      classes: 'classes',
      sessions: 'sessions',
      terms: 'terms',
      sections: 'sections',
      groups: 'class groups',
      subjects: 'subjects',
    };
    return labels[this.tab()];
  }

  activeClassCount() {
    return this.classes().filter((klass) => klass.status === 'active').length;
  }

  groupCountForSection(sectionId: string) {
    return this.classGroups().filter((group) => group.sectionId === sectionId).length;
  }

  branchLabel(branchId: string): string {
    return this.branches().find((b) => b.id === branchId)?.name ?? 'Unknown';
  }

  sectionLabel(sectionId: string): string {
    return this.sections().find((s) => s.id === sectionId)?.name ?? 'Unknown';
  }

  sessionLabel(sessionId: string): string {
    if (!sessionId) {
      return '—';
    }
    return this.sessions().find((s) => s.id === sessionId)?.name ?? 'Unknown';
  }

  groupLabel(groupId: string): string {
    if (!groupId) {
      return '—';
    }
    return this.classGroups().find((g) => g.id === groupId)?.name ?? 'Unknown';
  }

  openSessionSuccessor(session: SessionSummary) {
    this.editingSessionId.set(session.id);
    this.sessionSuccessorForm.reset({
      successorSessionId: session.successorSessionId ?? '',
    });
    this.openModal('sessionSuccessor');
  }

  openGroupSuccessor(group: ClassGroupSummary) {
    this.editingGroupId.set(group.id);
    this.groupSuccessorForm.reset({
      successorGroupId: group.successorGroupId ?? '',
    });
    this.openModal('groupSuccessor');
  }

  openPromote() {
    const active = this.sessions().find((s) => s.status === 'active');
    const next =
      (active?.successorSessionId &&
        this.sessions().find((s) => s.id === active.successorSessionId)) ||
      this.sessions().find((s) => s.id !== active?.id && s.status === 'planned');
    this.promoteForm.reset({
      fromSessionId: active?.id ?? this.sessions()[0]?.id ?? '',
      toSessionId: next?.id ?? '',
      branchId: this.branchContext.branchId() ?? '',
    });
    this.promoteResult.set(null);
    this.openModal('promote');
  }

  reload() {
    this.error.set('');
    void this.branchContext.ensureLoaded();
    this.http.get<BranchSummary[]>(`${API_BASE}/tenant/branches`).subscribe({
      next: (rows) => {
        this.branches.set(rows);
        const preferred = this.branchContext.branchId() ?? rows[0]?.id ?? '';
        if (preferred && !this.classForm.value.branchId) {
          this.classForm.patchValue({ branchId: preferred });
        }
      },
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
    this.http
      .post(`${API_BASE}/tenant/academics/sessions`, { ...raw, code: slugifyCode(raw.name, 'session') })
      .subscribe({
      next: () => {
        this.busy.set(false);
        this.sessionForm.reset({ name: '', startsOn: '', endsOn: '' });
        this.closeModal();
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
    this.http
      .post(`${API_BASE}/tenant/academics/terms`, { ...raw, code: slugifyCode(raw.name, 'term') })
      .subscribe({
      next: () => {
        this.busy.set(false);
        this.termForm.reset({
          sessionId: '',
          name: '',
          startsOn: '',
          endsOn: '',
        });
        this.closeModal();
        this.reload();
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? 'Term create failed');
      },
    });
  }

  nextSectionSortOrder(): number {
    const max = this.sections().reduce((acc, section) => Math.max(acc, section.sortOrder), 0);
    return max + 10;
  }

  openCreateSection() {
    this.error.set('');
    this.modal.set(null);
    this.tab.set('sections');
    this.editingSectionId.set('');
    this.editingSectionCode.set('');
    this.sectionForm.reset({
      name: '',
      sortOrder: this.nextSectionSortOrder(),
      status: 'active',
    });
    this.sectionEditor.set('create');
  }

  openEditSection(section: SectionSummary) {
    this.error.set('');
    this.modal.set(null);
    this.tab.set('sections');
    this.editingSectionId.set(section.id);
    this.editingSectionCode.set(section.code);
    this.sectionForm.reset({
      name: section.name,
      sortOrder: section.sortOrder,
      status: section.status,
    });
    this.sectionEditor.set('edit');
  }

  closeSectionEditor() {
    this.sectionEditor.set('closed');
    this.editingSectionId.set('');
    this.editingSectionCode.set('');
  }

  sectionStatusTone(status: SectionSummary['status']): string {
    if (status === 'active') {
      return 'green';
    }
    if (status === 'inactive') {
      return 'amber';
    }
    return 'slate';
  }

  saveSection() {
    if (this.sectionForm.invalid) {
      return;
    }
    const raw = this.sectionForm.getRawValue();
    this.busy.set(true);
    this.error.set('');

    if (this.sectionEditor() === 'edit') {
      const id = this.editingSectionId();
      this.http
        .put(`${API_BASE}/tenant/academics/sections/${id}`, {
          name: raw.name,
          sortOrder: Number(raw.sortOrder),
          status: raw.status,
        })
        .subscribe({
          next: () => {
            this.busy.set(false);
            this.closeSectionEditor();
            this.reload();
          },
          error: (err) => {
            this.busy.set(false);
            this.error.set(err?.error?.message ?? 'Section update failed');
          },
        });
      return;
    }

    this.http
      .post(`${API_BASE}/tenant/academics/sections`, {
        name: raw.name,
        code: slugifyCode(raw.name, 'section'),
        sortOrder: Number(raw.sortOrder),
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeSectionEditor();
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Section create failed');
        },
      });
  }

  setSectionStatus(section: SectionSummary, status: SectionSummary['status']) {
    this.busy.set(true);
    this.error.set('');
    this.http
      .put(`${API_BASE}/tenant/academics/sections/${section.id}`, {
        name: section.name,
        sortOrder: section.sortOrder,
        status,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Section status update failed');
        },
      });
  }

  addSectionStarter(starter: { code: string; name: string; sortOrder: number }) {
    this.busy.set(true);
    this.error.set('');
    this.http
      .post(`${API_BASE}/tenant/academics/sections`, {
        code: starter.code,
        name: starter.name,
        sortOrder: starter.sortOrder,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? `Could not add ${starter.name}`);
        },
      });
  }

  addMissingSectionStarters() {
    const missing = this.missingSectionStarters();
    if (!missing.length) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    let remaining = missing.length;
    let failed = '';
    for (const starter of missing) {
      this.http
        .post(`${API_BASE}/tenant/academics/sections`, {
          code: starter.code,
          name: starter.name,
          sortOrder: starter.sortOrder,
        })
        .subscribe({
          next: () => {
            remaining -= 1;
            if (remaining === 0) {
              this.busy.set(false);
              if (failed) {
                this.error.set(failed);
              }
              this.reload();
            }
          },
          error: (err) => {
            remaining -= 1;
            failed = err?.error?.message ?? `Could not add ${starter.name}`;
            if (remaining === 0) {
              this.busy.set(false);
              this.error.set(failed);
              this.reload();
            }
          },
        });
    }
  }

  createSubject() {
    if (this.subjectForm.invalid) {
      return;
    }
    this.busy.set(true);
    const raw = this.subjectForm.getRawValue();
    this.http
      .post(`${API_BASE}/tenant/academics/subjects`, { ...raw, code: slugifyCode(raw.name, 'subject') })
      .subscribe({
      next: () => {
        this.busy.set(false);
        this.subjectForm.reset({ name: '' });
        this.closeModal();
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
    this.http
      .post(`${API_BASE}/tenant/academics/class-groups`, {
        sectionId: raw.sectionId,
        name: raw.name,
        code: slugifyCode(raw.name, 'group'),
        successorGroupId: raw.successorGroupId || null,
      })
      .subscribe({
      next: () => {
        this.busy.set(false);
        this.classGroupForm.reset({ sectionId: '', name: '', successorGroupId: '' });
        this.closeModal();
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
    this.http
      .post(`${API_BASE}/tenant/academics/classes`, { ...raw, code: slugifyCode(raw.name, 'class') })
      .subscribe({
      next: () => {
        this.busy.set(false);
        this.classForm.reset({
          branchId: '',
          sessionId: '',
          sectionId: '',
          name: '',
        });
        this.closeModal();
        this.reload();
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? 'Class create failed');
      },
    });
  }

  saveSessionSuccessor() {
    const sessionId = this.editingSessionId();
    if (!sessionId) {
      return;
    }
    this.busy.set(true);
    const successorSessionId = this.sessionSuccessorForm.getRawValue().successorSessionId || null;
    this.http
      .put(`${API_BASE}/tenant/academics/sessions/${sessionId}/successor`, { successorSessionId })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Failed to save session successor');
        },
      });
  }

  saveGroupSuccessor() {
    const groupId = this.editingGroupId();
    if (!groupId) {
      return;
    }
    this.busy.set(true);
    const successorGroupId = this.groupSuccessorForm.getRawValue().successorGroupId || null;
    this.http
      .put(`${API_BASE}/tenant/academics/class-groups/${groupId}/successor`, { successorGroupId })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Failed to save class group successor');
        },
      });
  }

  runPromote(dryRun: boolean) {
    if (this.promoteForm.invalid) {
      return;
    }
    const raw = this.promoteForm.getRawValue();
    if (raw.fromSessionId === raw.toSessionId) {
      this.error.set('Choose different source and target sessions');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.http
      .post<PromoteResult>(`${API_BASE}/tenant/academics/sessions/${raw.fromSessionId}/promote`, {
        toSessionId: raw.toSessionId,
        branchId: raw.branchId || undefined,
        dryRun,
      })
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          this.promoteResult.set(result);
          if (!dryRun) {
            this.reload();
          }
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Promotion failed');
        },
      });
  }
}
