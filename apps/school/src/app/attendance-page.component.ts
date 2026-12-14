import { CommonModule, DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import {
  GeofenceMapComponent,
  IconComponent,
  PageHeaderComponent,
} from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { BranchContextService } from './branch-context.service';

interface AttendanceEvent {
  id: string;
  branchId: string;
  subjectType: string;
  subjectId: string;
  eventType: string;
  occurredAt: string;
  withinGeofence: boolean | null;
}

interface GeofenceZone {
  id: string;
  name: string;
  branchId: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

interface PersonOption {
  id: string;
  label: string;
  homeBranchId?: string | null;
}

interface LiveLocation {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  updatedAt: number;
}

type AttPeriod = 'today' | 'week' | 'month';
type PageMode = 'board' | 'student' | 'class' | 'geofence';

interface ClassOption {
  id: string;
  name: string;
  code?: string;
}

interface ClassRosterRow {
  studentId: string;
  admissionNumber: string;
  studentName: string;
  mark: 'check_in' | 'absent' | 'late';
}

@Component({
  selector: 'pw-attendance-page',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    ReactiveFormsModule,
    PageHeaderComponent,
    IconComponent,
    GeofenceMapComponent,
  ],
  template: `
    <div class="pw-page pw-att-page">
      @if (mode() === 'board') {
        <pw-page-header
          [crumbs]="[
            { label: 'Home', link: '/' },
            { label: 'Attendance' }
          ]"
          title="Attendance"
          subtitle="Sign yourself in with live GPS. Student registers stay separate."
        >
          <div class="pw-actions">
            @if (auth.hasPermission('attendance.students.record')) {
              <button type="button" class="pw-button pw-button-secondary" (click)="openClassRegister()">
                Class register
              </button>
              <button type="button" class="pw-button pw-button-secondary" (click)="openStudentRecord()">
                Record student
              </button>
            }
            @if (auth.hasPermission('attendance.zones.configure')) {
              <button type="button" class="pw-button pw-button-secondary" (click)="openGeofence()">
                Add geofence
              </button>
            }
            <button type="button" class="pw-button pw-button-secondary" (click)="reload()" [disabled]="busy()">
              {{ busy() ? 'Refreshing…' : 'Refresh' }}
            </button>
          </div>
        </pw-page-header>

        @if (error()) {
          <p class="pw-banner" role="alert">{{ error() }}</p>
        }

        @if (canSelfSign()) {
          <section class="pw-att-self" aria-label="Staff self sign">
            <div class="pw-att-self-copy">
              <p class="pw-att-kicker">{{ todayLabel }} · {{ branches.selected()?.name || 'Your branch' }}</p>
              <h2>{{ auth.user()?.displayName || 'Staff' }}</h2>
              <p>
                Only you can sign your own attendance. The system captures your current live location
                and validates it against the campus geofence when enabled.
              </p>

              <div class="pw-att-status" [attr.data-state]="myDayState()">
                <span>{{ myDayLabel() }}</span>
                @if (myLastEvent(); as last) {
                  <em>{{ last.occurredAt | date: 'shortTime' }}</em>
                }
              </div>

              <div class="pw-att-location" [attr.data-ready]="liveLocation() ? 'yes' : 'no'">
                <div>
                  <strong>{{ liveLocation() ? 'Live location ready' : locating() ? 'Finding your location…' : 'Location needed' }}</strong>
                  @if (liveLocation(); as loc) {
                    <span>
                      {{ loc.latitude | number: '1.5-5' }}, {{ loc.longitude | number: '1.5-5' }}
                      @if (loc.accuracyMeters != null) {
                        · ±{{ loc.accuracyMeters | number: '1.0-0' }} m
                      }
                    </span>
                  } @else {
                    <span>Allow location access so check-in can use your device GPS.</span>
                  }
                </div>
                <button
                  type="button"
                  class="pw-button pw-button-secondary"
                  (click)="refreshLiveLocation(true)"
                  [disabled]="locating()"
                >
                  {{ locating() ? 'Locating…' : 'Update location' }}
                </button>
              </div>

              <div class="pw-att-self-actions">
                @if (auth.hasPermission('attendance.self.checkin')) {
                  <button
                    type="button"
                    class="pw-button pw-button-primary pw-att-sign"
                    (click)="selfSign('check_in')"
                    [disabled]="!liveLocation() || busy() || myDayState() === 'in'"
                  >
                    Check in
                  </button>
                }
                @if (auth.hasPermission('attendance.self.checkout')) {
                  <button
                    type="button"
                    class="pw-button pw-button-secondary pw-att-sign"
                    (click)="selfSign('check_out')"
                    [disabled]="!liveLocation() || busy() || myDayState() !== 'in'"
                  >
                    Check out
                  </button>
                }
              </div>
            </div>

            <div class="pw-att-self-map">
              @if (activeZone(); as zone) {
                <pw-geofence-map
                  [latitude]="zone.latitude"
                  [longitude]="zone.longitude"
                  [radiusMeters]="zone.radiusMeters"
                  [label]="zone.name || branches.selected()?.name || 'Campus'"
                  [userLatitude]="liveLocation()?.latitude ?? null"
                  [userLongitude]="liveLocation()?.longitude ?? null"
                  [ariaLabel]="'Live location against ' + (zone.name || 'campus') + ' geofence'"
                  [height]="320"
                />
              } @else {
                <div class="pw-att-map-empty">
                  <strong>No campus geofence yet</strong>
                  <p>You can still sign with live GPS. Add a zone to validate distance to campus.</p>
                  @if (auth.hasPermission('attendance.zones.configure')) {
                    <button type="button" class="pw-button pw-button-primary" (click)="openGeofence()">
                      Add geofence
                    </button>
                  }
                </div>
              }
            </div>
          </section>
        }

        @if (auth.hasPermission('attendance.records.view')) {
          <section class="pw-kpi-grid" aria-label="Attendance summary">
            <article class="pw-kpi" data-tone="green">
              <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="people" /></span>
              <div class="pw-kpi-copy">
                <span>Present</span>
                <strong>{{ periodCount('check_in') }}</strong>
                <em>{{ periodPct('check_in') }}% of events</em>
              </div>
            </article>
            <article class="pw-kpi" data-tone="amber">
              <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="sun" /></span>
              <div class="pw-kpi-copy">
                <span>Late</span>
                <strong>{{ periodCount('late') }}</strong>
                <em>{{ periodPct('late') }}%</em>
              </div>
            </article>
            <article class="pw-kpi" data-tone="rose">
              <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="bubble" /></span>
              <div class="pw-kpi-copy">
                <span>Absent</span>
                <strong>{{ periodCount('absent') }}</strong>
                <em>{{ periodPct('absent') }}%</em>
              </div>
            </article>
            <article class="pw-kpi" data-tone="sky">
              <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="card" /></span>
              <div class="pw-kpi-copy">
                <span>Check-outs</span>
                <strong>{{ periodCount('check_out') }}</strong>
                <em>{{ periodPct('check_out') }}%</em>
              </div>
            </article>
          </section>

          <section class="pw-dash-main" aria-label="Attendance register">
            <div class="pw-panel">
              <header class="pw-panel-head">
                <div>
                  <h2>Register</h2>
                  <p>{{ filteredEvents().length }} events · {{ titleCase(attPeriod()) }}</p>
                </div>
                <div class="pw-period-tabs">
                  <button type="button" class="pw-tab" [class.is-active]="attPeriod() === 'today'" (click)="attPeriod.set('today')">Today</button>
                  <button type="button" class="pw-tab" [class.is-active]="attPeriod() === 'week'" (click)="attPeriod.set('week')">Week</button>
                  <button type="button" class="pw-tab" [class.is-active]="attPeriod() === 'month'" (click)="attPeriod.set('month')">Month</button>
                </div>
              </header>

              <div class="pw-filters">
                <div class="pw-actions">
                  <button type="button" class="pw-button pw-button-sm" [class.pw-button-primary]="subjectFilter() === 'all'" [class.pw-button-secondary]="subjectFilter() !== 'all'" (click)="subjectFilter.set('all')">All</button>
                  <button type="button" class="pw-button pw-button-sm" [class.pw-button-primary]="subjectFilter() === 'student'" [class.pw-button-secondary]="subjectFilter() !== 'student'" (click)="subjectFilter.set('student')">Students</button>
                  <button type="button" class="pw-button pw-button-sm" [class.pw-button-primary]="subjectFilter() === 'staff'" [class.pw-button-secondary]="subjectFilter() !== 'staff'" (click)="subjectFilter.set('staff')">Staff</button>
                </div>
              </div>

              <div class="pw-table-wrap">
                <table class="pw-table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Who</th>
                      <th>Type</th>
                      <th>Event</th>
                      <th>Geofence</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (event of filteredEvents(); track event.id) {
                      <tr>
                        <td>{{ event.occurredAt | date: 'short' }}</td>
                        <td>{{ subjectLabel(event) }}</td>
                        <td><span class="pw-pill">{{ titleCase(event.subjectType) }}</span></td>
                        <td>{{ eventLabel(event.eventType) }}</td>
                        <td>
                          @if (event.withinGeofence === true) {
                            <span class="pw-pill" data-tone="positive">Inside</span>
                          } @else if (event.withinGeofence === false) {
                            <span class="pw-pill" data-tone="danger">Outside</span>
                          } @else {
                            <span class="pw-dash">—</span>
                          }
                        </td>
                      </tr>
                    } @empty {
                      <tr>
                        <td colspan="5" class="pw-table-empty">No attendance events in this period yet.</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>

            <aside class="pw-panel">
              <header class="pw-panel-head">
                <div>
                  <h2>Geofence zones</h2>
                  <p>{{ geofences().length }} configured</p>
                </div>
              </header>
              <ul class="pw-list">
                @for (zone of geofences(); track zone.id) {
                  <li class="pw-row">
                    <div class="pw-row-copy">
                      <strong>{{ zone.name }}</strong>
                      <span>{{ zone.radiusMeters }} m radius</span>
                    </div>
                    <button type="button" class="pw-button pw-button-ghost pw-button-sm" (click)="selectedZoneId.set(zone.id)">
                      Focus
                    </button>
                  </li>
                } @empty {
                  <li class="pw-empty">
                    <strong>No geofence zones</strong>
                    <p>Configure a campus zone so check-ins can be validated on the server.</p>
                  </li>
                }
              </ul>
            </aside>
          </section>
        }
      } @else if (mode() === 'student') {
        <pw-page-header
          [crumbs]="[
            { label: 'Home', link: '/' },
            { label: 'Attendance', action: 'list' },
            { label: 'Record student' }
          ]"
          title="Record student attendance"
          subtitle="Mark a student present, late, absent or checked out. Staff must sign themselves."
          (crumbAction)="closeMode()"
        >
          <button type="button" class="pw-button pw-button-secondary" (click)="closeMode()">Cancel</button>
        </pw-page-header>

        @if (error()) {
          <p class="pw-banner" role="alert">{{ error() }}</p>
        }

        <section class="pw-form-panel" aria-label="Student attendance form">
          <form class="pw-form" [formGroup]="studentForm" (ngSubmit)="submitStudent()">
            <fieldset class="pw-form-section">
              <legend>Student event</legend>
              <div class="pw-form-grid">
                <label class="pw-field pw-span-2">
                  <span>Student</span>
                  <select formControlName="subjectId">
                    <option value="">Select student</option>
                    @for (person of students(); track person.id) {
                      <option [value]="person.id">{{ person.label }}</option>
                    }
                  </select>
                </label>
                <label class="pw-field">
                  <span>Event</span>
                  <select formControlName="eventType">
                    <option value="check_in">Check in</option>
                    <option value="check_out">Check out</option>
                    <option value="late">Late</option>
                    <option value="absent">Absent</option>
                  </select>
                </label>
              </div>
            </fieldset>
            <div class="pw-form-actions">
              <button type="button" class="pw-button pw-button-secondary" (click)="closeMode()">Cancel</button>
              <button class="pw-button pw-button-primary" type="submit" [disabled]="studentForm.invalid || busy()">
                {{ busy() ? 'Saving…' : 'Save attendance' }}
              </button>
            </div>
          </form>
        </section>
      } @else if (mode() === 'class') {
        <pw-page-header
          [crumbs]="[
            { label: 'Home', link: '/' },
            { label: 'Attendance', action: 'list' },
            { label: 'Class register' }
          ]"
          title="Class register"
          subtitle="Mark the whole class present, late, or absent in one save."
          (crumbAction)="closeMode()"
        >
          <button type="button" class="pw-button pw-button-secondary" (click)="closeMode()">Cancel</button>
        </pw-page-header>

        @if (error()) {
          <p class="pw-banner" role="alert">{{ error() }}</p>
        }
        @if (notice()) {
          <p class="pw-banner" role="status">{{ notice() }}</p>
        }

        <section class="pw-panel pw-class-att">
          <div class="pw-filters">
            <label class="pw-field">
              <span>Class</span>
              <select [value]="classId()" (change)="onClassPick($event)">
                <option value="">Select class</option>
                @for (row of classes(); track row.id) {
                  <option [value]="row.id">{{ row.name }}</option>
                }
              </select>
            </label>
            <div class="pw-actions">
              <button type="button" class="pw-button pw-button-secondary" (click)="markAllClass('check_in')" [disabled]="!classRoster().length">
                All present
              </button>
              <button type="button" class="pw-button pw-button-secondary" (click)="markAllClass('absent')" [disabled]="!classRoster().length">
                All absent
              </button>
              <button
                type="button"
                class="pw-button pw-button-primary"
                (click)="submitClassRegister()"
                [disabled]="busy() || !classRoster().length"
              >
                {{ busy() ? 'Saving…' : 'Save class register' }}
              </button>
            </div>
          </div>

          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr>
                  <th>Admission</th>
                  <th>Student</th>
                  <th>Mark</th>
                </tr>
              </thead>
              <tbody>
                @for (row of classRoster(); track row.studentId; let i = $index) {
                  <tr>
                    <td>{{ row.admissionNumber }}</td>
                    <td>{{ row.studentName }}</td>
                    <td>
                      <div class="pw-att-mark">
                        <button type="button" class="pw-button pw-button-sm" [class.pw-button-primary]="row.mark === 'check_in'" [class.pw-button-secondary]="row.mark !== 'check_in'" (click)="setClassMark(i, 'check_in')">Present</button>
                        <button type="button" class="pw-button pw-button-sm" [class.pw-button-primary]="row.mark === 'late'" [class.pw-button-secondary]="row.mark !== 'late'" (click)="setClassMark(i, 'late')">Late</button>
                        <button type="button" class="pw-button pw-button-sm" [class.pw-button-primary]="row.mark === 'absent'" [class.pw-button-secondary]="row.mark !== 'absent'" (click)="setClassMark(i, 'absent')">Absent</button>
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="3" class="pw-table-empty">Select a class to load its roster.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      } @else if (mode() === 'geofence') {
        <pw-page-header
          [crumbs]="[
            { label: 'Home', link: '/' },
            { label: 'Attendance', action: 'list' },
            { label: 'Geofence' }
          ]"
          title="Add geofence zone"
          subtitle="Circular campus boundary used for attendance validation."
          (crumbAction)="closeMode()"
        >
          <button type="button" class="pw-button pw-button-secondary" (click)="closeMode()">Cancel</button>
        </pw-page-header>

        @if (error()) {
          <p class="pw-banner" role="alert">{{ error() }}</p>
        }

        <section class="pw-form-panel" aria-label="Geofence form">
          <form class="pw-form" [formGroup]="geofenceForm" (ngSubmit)="submitGeofence()">
            <fieldset class="pw-form-section">
              <legend>Zone</legend>
              <div class="pw-form-grid">
                <label class="pw-field pw-span-2">
                  <span>Name</span>
                  <input formControlName="name" placeholder="Main gate" />
                </label>
                <label class="pw-field">
                  <span>Latitude</span>
                  <input type="number" step="any" formControlName="latitude" />
                </label>
                <label class="pw-field">
                  <span>Longitude</span>
                  <input type="number" step="any" formControlName="longitude" />
                </label>
                <label class="pw-field">
                  <span>Radius (metres)</span>
                  <input type="number" formControlName="radiusMeters" />
                </label>
              </div>
              <div class="pw-form-actions" style="justify-content: flex-start; border: 0; padding-top: 0">
                <button type="button" class="pw-button pw-button-secondary" (click)="useLiveForGeofence()" [disabled]="locating()">
                  {{ locating() ? 'Locating…' : 'Use my live location' }}
                </button>
              </div>
            </fieldset>
            <div class="pw-form-actions">
              <button type="button" class="pw-button pw-button-secondary" (click)="closeMode()">Cancel</button>
              <button class="pw-button pw-button-primary" type="submit" [disabled]="geofenceForm.invalid || busy()">
                {{ busy() ? 'Saving…' : 'Save zone' }}
              </button>
            </div>
          </form>
        </section>
      }
    </div>
  `,
  styles: `
    .pw-att-page {
      display: grid;
      gap: 20px;
    }

    .pw-att-self {
      display: grid;
      grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
      gap: 0;
      overflow: hidden;
      border: 1px solid color-mix(in srgb, var(--pw-border) 88%, transparent);
      border-radius: 18px;
      background:
        radial-gradient(120% 80% at 0% 0%, color-mix(in srgb, var(--pw-accent) 12%, transparent), transparent 55%),
        linear-gradient(180deg, color-mix(in srgb, var(--pw-surface) 96%, #fff), var(--pw-surface));
      box-shadow: 0 18px 40px rgba(15, 23, 42, 0.05);
    }

    .pw-att-self-copy {
      padding: 28px 28px 24px;
      display: grid;
      gap: 16px;
      align-content: start;
    }

    .pw-class-att {
      display: grid;
      gap: 16px;
      padding: 20px;
    }

    .pw-class-att .pw-filters {
      display: flex;
      flex-wrap: wrap;
      gap: 12px 16px;
      align-items: end;
      justify-content: space-between;
    }

    .pw-class-att .pw-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .pw-att-mark {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .pw-att-kicker {
      margin: 0;
      font-size: 12px;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--pw-muted);
    }

    .pw-att-self-copy h2 {
      margin: 0;
      font-size: clamp(1.6rem, 2vw, 2rem);
      line-height: 1.15;
      color: var(--pw-ink);
    }

    .pw-att-self-copy > p {
      margin: 0;
      max-width: 42ch;
      color: var(--pw-muted);
      line-height: 1.5;
    }

    .pw-att-status {
      display: inline-flex;
      align-items: baseline;
      gap: 10px;
      width: fit-content;
      padding: 8px 12px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--pw-border) 55%, transparent);
      font-size: 13px;
      font-weight: 600;
    }

    .pw-att-status em {
      font-style: normal;
      font-weight: 500;
      color: var(--pw-muted);
    }

    .pw-att-status[data-state='in'] {
      background: color-mix(in srgb, var(--pw-accent) 16%, transparent);
      color: var(--pw-accent-deep, var(--pw-accent));
    }

    .pw-att-status[data-state='out'] {
      background: color-mix(in srgb, #ca8a04 16%, transparent);
      color: #92400e;
    }

    .pw-att-location {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 16px;
      border-radius: 14px;
      border: 1px solid color-mix(in srgb, var(--pw-border) 90%, transparent);
      background: color-mix(in srgb, var(--pw-surface) 70%, #fff);
    }

    .pw-att-location[data-ready='yes'] {
      border-color: color-mix(in srgb, var(--pw-accent) 35%, var(--pw-border));
    }

    .pw-att-location strong {
      display: block;
      font-size: 14px;
    }

    .pw-att-location span {
      display: block;
      margin-top: 4px;
      font-size: 12px;
      color: var(--pw-muted);
      font-variant-numeric: tabular-nums;
    }

    .pw-att-self-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }

    .pw-att-sign {
      min-width: 140px;
      min-height: 44px;
    }

    .pw-att-self-map {
      min-height: 320px;
      background: #e8eef0;
    }

    .pw-att-map-empty {
      height: 100%;
      min-height: 320px;
      display: grid;
      place-content: center;
      gap: 8px;
      padding: 24px;
      text-align: center;
      color: var(--pw-muted);
    }

    .pw-att-map-empty strong {
      color: var(--pw-ink);
    }

    @media (max-width: 960px) {
      .pw-att-self {
        grid-template-columns: 1fr;
      }

      .pw-att-location {
        flex-direction: column;
        align-items: stretch;
      }
    }
  `,
})
export class AttendancePageComponent implements OnInit, OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  readonly branches = inject(BranchContextService);

  readonly events = signal<AttendanceEvent[]>([]);
  readonly geofences = signal<GeofenceZone[]>([]);
  readonly students = signal<PersonOption[]>([]);
  readonly staff = signal<PersonOption[]>([]);
  readonly subjectFilter = signal<'all' | 'student' | 'staff'>('all');
  readonly attPeriod = signal<AttPeriod>('today');
  readonly selectedZoneId = signal<string | null>(null);
  readonly mode = signal<PageMode>('board');
  readonly busy = signal(false);
  readonly locating = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly liveLocation = signal<LiveLocation | null>(null);
  readonly classes = signal<ClassOption[]>([]);
  readonly classId = signal('');
  readonly classRoster = signal<ClassRosterRow[]>([]);

  private watchId: number | null = null;

  readonly todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  readonly activeZone = computed(() => {
    const zones = this.geofences();
    const selected = this.selectedZoneId();
    return zones.find((zone) => zone.id === selected) ?? zones[0] ?? null;
  });

  readonly periodEvents = computed(() => {
    const cutoff = this.periodCutoff();
    const filter = this.subjectFilter();
    return this.events().filter((event) => {
      if (new Date(event.occurredAt) < cutoff) {
        return false;
      }
      return filter === 'all' || event.subjectType === filter;
    });
  });

  readonly filteredEvents = computed(() => this.periodEvents());

  readonly myEventsToday = computed(() => {
    const me = this.auth.user()?.id;
    if (!me) {
      return [];
    }
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return this.events()
      .filter(
        (event) =>
          event.subjectType === 'staff' &&
          event.subjectId === me &&
          new Date(event.occurredAt) >= start,
      )
      .slice()
      .sort((a, b) => +new Date(a.occurredAt) - +new Date(b.occurredAt));
  });

  readonly myLastEvent = computed(() => {
    const rows = this.myEventsToday();
    return rows[rows.length - 1] ?? null;
  });

  readonly myDayState = computed<'in' | 'out' | 'none'>(() => {
    const last = this.myLastEvent();
    if (!last) {
      return 'none';
    }
    if (last.eventType === 'check_in' || last.eventType === 'late') {
      return 'in';
    }
    if (last.eventType === 'check_out') {
      return 'out';
    }
    return 'none';
  });

  readonly studentForm = this.fb.nonNullable.group({
    subjectId: ['', Validators.required],
    eventType: ['check_in', Validators.required],
  });

  readonly geofenceForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    latitude: [10.5222, Validators.required],
    longitude: [7.4383, Validators.required],
    radiusMeters: [150, [Validators.required, Validators.min(10), Validators.max(50000)]],
  });

  ngOnInit() {
    void this.branches.ensureLoaded().then(() => this.reload());
    this.startLiveLocation();
  }

  ngOnDestroy() {
    this.stopLiveLocation();
  }

  canSelfSign() {
    return (
      this.auth.hasPermission('attendance.self.checkin') ||
      this.auth.hasPermission('attendance.self.checkout')
    );
  }

  myDayLabel() {
    switch (this.myDayState()) {
      case 'in':
        return 'Checked in';
      case 'out':
        return 'Checked out';
      default:
        return 'Not signed yet today';
    }
  }

  reload() {
    this.busy.set(true);
    this.error.set('');
    const branchId = this.branches.branchId();
    const params = branchId ? { branchId } : undefined;

    if (
      this.auth.hasPermission('attendance.records.view') ||
      this.auth.hasPermission('attendance.self.checkin') ||
      this.auth.hasPermission('attendance.self.checkout')
    ) {
      this.http.get<AttendanceEvent[]>(`${API_BASE}/tenant/attendance/events`, { params }).subscribe({
        next: (rows) => {
          this.events.set(rows);
          this.busy.set(false);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Failed to load attendance');
        },
      });
    } else {
      this.busy.set(false);
    }

    this.http.get<GeofenceZone[]>(`${API_BASE}/tenant/attendance/geofences`, { params }).subscribe({
      next: (rows) => {
        this.geofences.set(rows);
        if (!this.selectedZoneId() && rows[0]) {
          this.selectedZoneId.set(rows[0].id);
        }
      },
      error: () => this.geofences.set([]),
    });

    if (this.auth.hasPermission('attendance.students.record')) {
      this.http
        .get<
          Array<{
            id: string;
            firstName: string;
            lastName: string;
            admissionNumber: string;
            homeBranchId?: string;
          }>
        >(`${API_BASE}/tenant/students`, { params })
        .subscribe({
          next: (rows) =>
            this.students.set(
              rows.map((row) => ({
                id: row.id,
                label: `${row.admissionNumber} · ${row.firstName} ${row.lastName}`,
                homeBranchId: row.homeBranchId,
              })),
            ),
          error: () => this.students.set([]),
        });
    }

    if (this.auth.hasPermission('attendance.records.view')) {
      this.http
        .get<Array<{ id: string; displayName: string; email: string; homeBranchId: string | null }>>(
          `${API_BASE}/tenant/hr/staff`,
        )
        .subscribe({
          next: (rows) =>
            this.staff.set(
              rows.map((row) => ({
                id: row.id,
                label: `${row.displayName} · ${row.email}`,
                homeBranchId: row.homeBranchId,
              })),
            ),
          error: () => this.staff.set([]),
        });
    }
  }

  private periodCutoff() {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    if (this.attPeriod() === 'week') {
      start.setDate(start.getDate() - 6);
    } else if (this.attPeriod() === 'month') {
      start.setDate(start.getDate() - 29);
    }
    return start;
  }

  periodCount(type: string) {
    return this.periodEvents().filter((event) => event.eventType === type).length;
  }

  periodPct(type: string) {
    const total = this.periodEvents().length;
    if (!total) {
      return 0;
    }
    return Math.round((this.periodCount(type) / total) * 1000) / 10;
  }

  titleCase(value: string) {
    return value
      .split(/[_\s]+/)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ');
  }

  eventLabel(type: string) {
    switch (type) {
      case 'check_in':
        return 'Check in';
      case 'check_out':
        return 'Check out';
      case 'late':
        return 'Late';
      case 'absent':
        return 'Absent';
      default:
        return this.titleCase(type);
    }
  }

  subjectLabel(event: AttendanceEvent) {
    if (event.subjectType === 'staff' && event.subjectId === this.auth.user()?.id) {
      return `${this.auth.user()?.displayName || 'You'} (you)`;
    }
    const pool = event.subjectType === 'staff' ? this.staff() : this.students();
    return pool.find((row) => row.id === event.subjectId)?.label ?? event.subjectId.slice(0, 8);
  }

  openStudentRecord() {
    this.error.set('');
    this.notice.set('');
    this.studentForm.reset({ subjectId: '', eventType: 'check_in' });
    this.mode.set('student');
  }

  openClassRegister() {
    this.error.set('');
    this.notice.set('');
    this.classId.set('');
    this.classRoster.set([]);
    this.mode.set('class');
    this.http.get<ClassOption[]>(`${API_BASE}/tenant/academics/classes`).subscribe({
      next: (rows) => this.classes.set(rows),
      error: () => this.classes.set([]),
    });
  }

  onClassPick(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    this.classId.set(value);
    this.classRoster.set([]);
    this.error.set('');
    if (!value) {
      return;
    }
    this.busy.set(true);
    this.http
      .get<
        Array<{
          studentId: string;
          admissionNumber: string;
          studentName: string;
        }>
      >(`${API_BASE}/tenant/academics/classes/${value}/roster`)
      .subscribe({
        next: (rows) => {
          this.busy.set(false);
          this.classRoster.set(
            rows.map((row) => ({
              studentId: row.studentId,
              admissionNumber: row.admissionNumber,
              studentName: row.studentName,
              mark: 'check_in' as const,
            })),
          );
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(this.readError(err, 'Could not load class roster'));
        },
      });
  }

  setClassMark(index: number, mark: ClassRosterRow['mark']) {
    this.classRoster.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, mark } : row)),
    );
  }

  markAllClass(mark: ClassRosterRow['mark']) {
    this.classRoster.update((rows) => rows.map((row) => ({ ...row, mark })));
  }

  submitClassRegister() {
    const branchId = this.branches.branchId();
    const classId = this.classId();
    const roster = this.classRoster();
    if (!branchId || !classId || !roster.length) {
      this.error.set('Select a class with students before saving');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    this.http
      .post<{ count: number; className?: string }>(`${API_BASE}/tenant/attendance/class`, {
        branchId,
        classId,
        entries: roster.map((row) => ({
          studentId: row.studentId,
          eventType: row.mark,
        })),
      })
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          this.notice.set(
            `Saved ${result.count} mark${result.count === 1 ? '' : 's'}${result.className ? ` for ${result.className}` : ''}.`,
          );
          this.reload();
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(this.readError(err, 'Could not save class register'));
        },
      });
  }

  openGeofence() {
    this.error.set('');
    const selected = this.branches.selected();
    const live = this.liveLocation();
    this.geofenceForm.reset({
      name: selected ? `${selected.name} gate` : 'Main gate',
      latitude: live?.latitude ?? selected?.latitude ?? 10.5222,
      longitude: live?.longitude ?? selected?.longitude ?? 7.4383,
      radiusMeters: selected?.geofenceRadiusMeters ?? 150,
    });
    this.mode.set('geofence');
  }

  closeMode() {
    this.mode.set('board');
  }

  startLiveLocation() {
    if (!navigator.geolocation) {
      this.error.set('Geolocation is not available in this browser');
      return;
    }
    this.locating.set(true);
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        this.liveLocation.set({
          latitude: Number(pos.coords.latitude.toFixed(7)),
          longitude: Number(pos.coords.longitude.toFixed(7)),
          accuracyMeters: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
          updatedAt: Date.now(),
        });
        this.locating.set(false);
      },
      () => {
        this.locating.set(false);
        if (!this.liveLocation()) {
          this.error.set('Unable to read your live location. Allow location access and try again.');
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
  }

  stopLiveLocation() {
    if (this.watchId != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  }

  refreshLiveLocation(force = false) {
    if (!navigator.geolocation) {
      this.error.set('Geolocation is not available in this browser');
      return;
    }
    this.locating.set(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.liveLocation.set({
          latitude: Number(pos.coords.latitude.toFixed(7)),
          longitude: Number(pos.coords.longitude.toFixed(7)),
          accuracyMeters: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
          updatedAt: Date.now(),
        });
        this.locating.set(false);
        if (force) {
          this.error.set('');
        }
      },
      () => {
        this.locating.set(false);
        this.error.set('Unable to capture live location');
      },
      { enableHighAccuracy: true, maximumAge: force ? 0 : 3000, timeout: 15000 },
    );
  }

  useLiveForGeofence() {
    const apply = (loc: LiveLocation) => {
      this.geofenceForm.patchValue({
        latitude: loc.latitude,
        longitude: loc.longitude,
      });
    };
    const current = this.liveLocation();
    if (current) {
      apply(current);
      return;
    }
    this.refreshLiveLocation(true);
    const sub = setInterval(() => {
      const loc = this.liveLocation();
      if (loc) {
        apply(loc);
        clearInterval(sub);
      }
    }, 400);
    setTimeout(() => clearInterval(sub), 16000);
  }

  selfSign(eventType: 'check_in' | 'check_out') {
    const loc = this.liveLocation();
    if (!loc) {
      this.error.set('Wait for live location before signing');
      this.refreshLiveLocation(true);
      return;
    }
    const branchId = this.branches.branchId() || this.branches.branches()[0]?.id;
    if (!branchId) {
      this.error.set('Select a branch before signing attendance');
      return;
    }
    // Refresh immediately before submit so the stamp is current.
    this.locating.set(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const latitude = Number(pos.coords.latitude.toFixed(7));
        const longitude = Number(pos.coords.longitude.toFixed(7));
        const accuracyMeters = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined;
        this.liveLocation.set({
          latitude,
          longitude,
          accuracyMeters: accuracyMeters ?? null,
          updatedAt: Date.now(),
        });
        this.locating.set(false);
        this.busy.set(true);
        this.error.set('');
        const path = eventType === 'check_in' ? 'check-in' : 'check-out';
        this.http
          .post(`${API_BASE}/tenant/attendance/self/${path}`, {
            branchId,
            latitude,
            longitude,
            accuracyMeters,
          })
          .subscribe({
            next: () => {
              this.busy.set(false);
              this.reload();
            },
            error: (err) => {
              this.busy.set(false);
              this.error.set(err?.error?.message ?? 'Self-sign failed');
            },
          });
      },
      () => {
        this.locating.set(false);
        this.error.set('Live location is required to sign attendance');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  }

  submitStudent() {
    if (this.studentForm.invalid) {
      return;
    }
    const branchId = this.branches.branchId() || this.branches.branches()[0]?.id;
    if (!branchId) {
      this.error.set('Select a branch before recording attendance');
      return;
    }
    const raw = this.studentForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/attendance/events`, {
        branchId,
        subjectType: 'student',
        subjectId: raw.subjectId,
        eventType: raw.eventType,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeMode();
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Attendance save failed');
        },
      });
  }

  submitGeofence() {
    if (this.geofenceForm.invalid) {
      return;
    }
    const branchId = this.branches.branchId() || this.branches.branches()[0]?.id;
    if (!branchId) {
      this.error.set('Select a branch before adding a geofence');
      return;
    }
    const raw = this.geofenceForm.getRawValue();
    this.busy.set(true);
    this.http
      .post(`${API_BASE}/tenant/attendance/geofences`, {
        branchId,
        name: raw.name,
        latitude: raw.latitude,
        longitude: raw.longitude,
        radiusMeters: raw.radiusMeters,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeMode();
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Geofence save failed');
        },
      });
  }

  private readError(err: unknown, fallback: string) {
    const message =
      err && typeof err === 'object' && 'error' in err
        ? (err as { error?: { message?: string } }).error?.message
        : undefined;
    return message || fallback;
  }
}
