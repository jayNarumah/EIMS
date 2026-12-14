import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  ConfirmService,
  IconComponent,
  ModalComponent,
  PageHeaderComponent,
  PaystackCheckoutService,
} from '@plentywise/ui';
import { API_BASE } from './api-base';
import { AuthService } from './auth.service';
import { BranchContextService } from './branch-context.service';
import { slugifyCode } from './form-helpers';

type FeesSection = 'catalog' | 'structures' | 'invoices' | 'methods' | 'settings' | 'collections';

interface FeeStructure {
  id: string;
  code: string;
  name: string;
  amountMinor: number;
  currency: string;
  frequency: string;
  active: boolean;
}

interface FeeInvoice {
  id: string;
  invoiceNumber: string;
  description: string;
  amountMinor: number;
  paidMinor?: number;
  outstandingMinor?: number;
  currency?: string;
  status: string;
  branchId: string;
  studentId?: string | null;
  issuedOn?: string;
  dueOn?: string | null;
  allowPartial?: boolean;
  minPaymentMinor?: number;
}

interface PaymentMethod {
  id: string;
  branchId: string | null;
  methodType: 'cash' | 'bank_transfer' | 'pos' | 'online';
  label: string;
  enabled: boolean;
  details: {
    bankName?: string;
    accountName?: string;
    accountNumber?: string;
    instructions?: string;
    provider?: string;
    terminalId?: string;
  };
  sortOrder: number;
}

interface StudentOption {
  id: string;
  admissionNumber: string;
  firstName: string;
  lastName: string;
}

interface FeePaymentGroupItem {
  id: string;
  name: string;
  amountMinor: number;
  sortOrder: number;
}

interface FeePaymentGroup {
  id: string;
  branchId: string;
  code: string;
  name: string;
  description?: string | null;
  currency: string;
  allowPartial: boolean;
  minPaymentMinor: number;
  active: boolean;
  totalAmountMinor: number;
  items: FeePaymentGroupItem[];
}

interface SectionOption {
  id: string;
  name: string;
  code: string;
}

interface ClassOption {
  id: string;
  name: string;
  code: string;
}

interface SettingValue {
  key: string;
  value: unknown;
  scopeType: string;
}

interface CheckoutConfig {
  configured: boolean;
  publicKey?: string;
  source?: string;
}

@Component({
  selector: 'pw-fees-page',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, IconComponent, ModalComponent, RouterLink],
  styles: [
    `
      .pw-fees-sections {
        display: flex;
        flex-wrap: wrap;
        gap: 0.35rem;
        margin: 0 0 1.1rem;
        padding: 0.3rem;
        width: fit-content;
        max-width: 100%;
        border-radius: 0.7rem;
        border: 1px solid var(--pw-separator);
        background: color-mix(in srgb, var(--pw-fill) 92%, var(--pw-elevated));
      }
      .pw-fees-section-btn {
        appearance: none;
        border: 0;
        background: transparent;
        border-radius: 0.5rem;
        min-height: 2.35rem;
        padding: 0.45rem 0.95rem;
        font: inherit;
        font-size: 0.84rem;
        font-weight: 650;
        color: var(--pw-secondary);
        cursor: pointer;
      }
      .pw-fees-section-btn.is-active {
        background: var(--pw-elevated);
        color: var(--pw-label);
        box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
      }
      .pw-fees-section-btn:focus-visible {
        outline: none;
        box-shadow: var(--pw-ring);
      }
      .pw-panel + .pw-panel {
        margin-top: 0.9rem;
      }
      .pw-panel .pw-table-wrap {
        border: 0;
        border-radius: 0;
      }
      .pw-method-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.85rem;
        padding: 1rem 1.1rem 1.15rem;
      }
      @media (max-width: 900px) {
        .pw-method-grid {
          grid-template-columns: 1fr;
        }
      }
      .pw-method-card {
        display: grid;
        gap: 0.75rem;
        padding: 1rem;
        border: 1px solid var(--pw-separator);
        border-radius: 0.75rem;
        background: color-mix(in srgb, var(--pw-fill) 70%, var(--pw-elevated));
      }
      .pw-method-card.is-off {
        opacity: 0.72;
      }
      .pw-method-top {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 0.75rem;
      }
      .pw-method-top strong {
        display: block;
        font-size: 0.95rem;
      }
      .pw-method-top span {
        display: block;
        margin-top: 0.15rem;
        font-size: 0.78rem;
        color: var(--pw-secondary);
      }
      .pw-method-fields {
        display: grid;
        gap: 0.55rem;
      }
      .pw-method-fields .pw-field {
        margin: 0;
      }
      .pw-settings-form {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.85rem 1rem;
        padding: 1.1rem;
      }
      @media (max-width: 760px) {
        .pw-settings-form {
          grid-template-columns: 1fr;
        }
      }
      .pw-settings-form .pw-field-wide {
        grid-column: 1 / -1;
      }
      .pw-check-row {
        display: flex;
        align-items: center;
        gap: 0.55rem;
        min-height: 2.4rem;
        font-size: 0.9rem;
        font-weight: 600;
        color: var(--pw-label);
      }
      .pw-check-row input {
        width: 1rem;
        height: 1rem;
      }
      .pw-provider-note {
        margin: 0;
        padding: 0.85rem 1.1rem 1.15rem;
        font-size: 0.84rem;
        color: var(--pw-secondary);
        border-top: 1px solid var(--pw-separator);
      }
      .pw-channel-fieldset {
        margin: 0;
        padding: 0.85rem 0 0;
        border: 0;
        border-top: 1px solid var(--pw-separator);
      }
      .pw-channel-fieldset legend {
        padding: 0;
        font-size: 0.82rem;
        font-weight: 700;
        color: var(--pw-label);
      }
      .pw-fieldset-hint {
        margin: 0.35rem 0 0.65rem;
        font-size: 0.78rem;
        color: var(--pw-secondary);
      }
      .pw-channel-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.35rem 0.75rem;
      }
      @media (max-width: 760px) {
        .pw-channel-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
      .pw-money-hint {
        margin: 0.25rem 0 0;
        font-size: 0.75rem;
        color: var(--pw-tertiary);
      }
      .pw-group-item-list {
        margin: 0;
        padding: 0.35rem 0 0.15rem 1rem;
        font-size: 0.8rem;
        color: var(--pw-secondary);
        list-style: disc;
      }
      .pw-group-item-list li {
        margin: 0.15rem 0;
      }
      .pw-group-expand {
        appearance: none;
        border: 0;
        background: transparent;
        font: inherit;
        font-size: 0.8rem;
        font-weight: 650;
        color: var(--pw-accent-deep);
        cursor: pointer;
        padding: 0;
      }
      .pw-group-expand:focus-visible {
        outline: none;
        box-shadow: var(--pw-ring);
        border-radius: 0.25rem;
      }
      .pw-item-rows {
        display: grid;
        gap: 0.55rem;
      }
      .pw-item-row {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(6rem, 8rem) auto;
        gap: 0.5rem;
        align-items: end;
      }
      @media (max-width: 560px) {
        .pw-item-row {
          grid-template-columns: 1fr;
        }
      }
    `,
  ],
  template: `
    <div class="pw-page">
      <pw-page-header
        [crumbs]="[
          { label: 'Home', link: '/' },
          { label: 'Fees' }
        ]"
        title="Fees"
        [subtitle]="sectionSubtitle()"
      >
        @if (section() === 'catalog' && auth.hasPermission('fees.structures.manage')) {
          <button type="button" class="pw-button pw-button-primary" (click)="openModal('structure')">
            New Fee Structure
          </button>
        }
        @if (section() === 'structures' && auth.hasPermission('fees.structures.manage')) {
          <div class="pw-panel-actions">
            <button type="button" class="pw-button pw-button-primary" (click)="openModal('group')">
              New Payment Group
            </button>
            @if (auth.hasPermission('fees.invoices.manage')) {
              <button type="button" class="pw-button pw-button-secondary" (click)="openModal('assign')">
                Assign Payment
              </button>
            }
          </div>
        }
        @if (section() === 'invoices' && auth.hasPermission('fees.invoices.manage')) {
          <button type="button" class="pw-button pw-button-primary" (click)="openModal('invoice')">
            Create Invoice
          </button>
        }
        @if (section() === 'collections' && auth.hasPermission('fees.payments.record')) {
          <button type="button" class="pw-button pw-button-primary" (click)="setSection('invoices')">
            Open Invoices
          </button>
        }
        @if (section() === 'methods' && auth.hasPermission('fees.methods.manage')) {
          <button type="button" class="pw-button pw-button-primary" (click)="openModal('method')">
            Add Method
          </button>
        }
      </pw-page-header>

      @if (notice()) {
        <p class="pw-banner" role="status">{{ notice() }}</p>
      }
      @if (error()) {
        <p class="pw-banner" role="alert">{{ error() }}</p>
      }

      <div class="pw-fees-sections" role="tablist" aria-label="Fees Sections">
        @if (canViewStructures()) {
          <button
            type="button"
            role="tab"
            class="pw-fees-section-btn"
            [class.is-active]="section() === 'catalog'"
            [attr.aria-selected]="section() === 'catalog'"
            (click)="setSection('catalog')"
          >
            Fee Structures
          </button>
          <button
            type="button"
            role="tab"
            class="pw-fees-section-btn"
            [class.is-active]="section() === 'structures'"
            [attr.aria-selected]="section() === 'structures'"
            (click)="setSection('structures')"
          >
            Payment Groups
          </button>
        }
        @if (canViewInvoices()) {
          <button
            type="button"
            role="tab"
            class="pw-fees-section-btn"
            [class.is-active]="section() === 'collections'"
            [attr.aria-selected]="section() === 'collections'"
            (click)="setSection('collections')"
          >
            Collections
          </button>
          <button
            type="button"
            role="tab"
            class="pw-fees-section-btn"
            [class.is-active]="section() === 'invoices'"
            [attr.aria-selected]="section() === 'invoices'"
            (click)="setSection('invoices')"
          >
            Invoices
          </button>
        }
        @if (canViewMethods()) {
          <button
            type="button"
            role="tab"
            class="pw-fees-section-btn"
            [class.is-active]="section() === 'methods'"
            [attr.aria-selected]="section() === 'methods'"
            (click)="setSection('methods')"
          >
            Payment Methods
          </button>
        }
        @if (canViewSettings()) {
          <button
            type="button"
            role="tab"
            class="pw-fees-section-btn"
            [class.is-active]="section() === 'settings'"
            [attr.aria-selected]="section() === 'settings'"
            (click)="setSection('settings')"
          >
            Payment Settings
          </button>
        }
      </div>

      @if (section() === 'catalog' && canViewStructures()) {
        <section class="pw-panel">
          <header class="pw-panel-head">
            <div>
              <h2>Fee Structures</h2>
              <p>Catalogue of billable items used when creating invoices.</p>
            </div>
          </header>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Amount</th>
                  <th>Frequency</th>
                </tr>
              </thead>
              <tbody>
                @for (row of structures(); track row.id) {
                  <tr>
                    <td>{{ row.code }}</td>
                    <td>{{ row.name }}</td>
                    <td>{{ formatMoney(row.amountMinor, row.currency) }}</td>
                    <td>{{ frequencyLabel(row.frequency) }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="4" class="pw-table-empty">No fee structures yet. Create one to invoice against.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (section() === 'collections' && canViewInvoices()) {
        <section class="pw-kpi-grid" aria-label="Collections summary">
          <article class="pw-kpi" data-tone="amber">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="card" /></span>
            <div class="pw-kpi-copy">
              <span>Open invoices</span>
              <strong>{{ openInvoiceCount() }}</strong>
            </div>
          </article>
          <article class="pw-kpi" data-tone="green">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="heart" /></span>
            <div class="pw-kpi-copy">
              <span>Paid</span>
              <strong>{{ paidInvoiceCount() }}</strong>
            </div>
          </article>
          <article class="pw-kpi" data-tone="sky">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="chart" /></span>
            <div class="pw-kpi-copy">
              <span>Outstanding</span>
              <strong>{{ formatMoney(openInvoiceAmountMinor()) }}</strong>
            </div>
          </article>
        </section>
        <section class="pw-panel">
          <header class="pw-panel-head">
            <div>
              <h2>Collect fees</h2>
              <p>Open balances ready for cash desk or online checkout.</p>
            </div>
          </header>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Description</th>
                  <th>Outstanding</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (row of collectibleInvoices(); track row.id) {
                  <tr>
                    <td>{{ row.invoiceNumber }}</td>
                    <td>{{ row.description }}</td>
                    <td>
                      <div class="pw-cell-stack">
                        <strong>{{ formatMoney(outstandingOf(row), row.currency) }}</strong>
                        @if ((row.paidMinor ?? 0) > 0) {
                          <span>of {{ formatMoney(row.amountMinor, row.currency) }}</span>
                        }
                      </div>
                    </td>
                    <td><span class="pw-pill" data-tone="warning">{{ statusLabel(row.status) }}</span></td>
                    <td>
                      <div class="pw-cell-actions">
                        @if (canRecordCash()) {
                          <button type="button" class="pw-button pw-button-secondary" (click)="openCashModal(row)">Cash</button>
                        }
                        @if (auth.hasPermission('fees.checkout.initiate') && onlineCheckoutEnabled()) {
                          <button type="button" class="pw-button pw-button-primary" (click)="checkoutInvoice(row)" [disabled]="busy()">
                            Paystack
                          </button>
                        }
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="pw-table-empty">No open invoices to collect.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (section() === 'structures' && canViewStructures()) {
        <section class="pw-kpi-grid" aria-label="Payment Group Summary">
          <article class="pw-kpi" data-tone="green">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="card" /></span>
            <div class="pw-kpi-copy">
              <span>Groups</span>
              <strong>{{ groups().length }}</strong>
              <em>Payment Bundles</em>
            </div>
          </article>
          <article class="pw-kpi" data-tone="mint">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="heart" /></span>
            <div class="pw-kpi-copy">
              <span>Active</span>
              <strong>{{ activeGroupCount() }}</strong>
              <em>Ready To Assign</em>
            </div>
          </article>
          <article class="pw-kpi" data-tone="gold">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="chart" /></span>
            <div class="pw-kpi-copy">
              <span>Catalogue Value</span>
              <strong>{{ formatMoney(groupCatalogueTotal()) }}</strong>
              <em>Sum Of Group Totals</em>
            </div>
          </article>
        </section>

        <div class="pw-filters">
          <label class="pw-search pw-toolbar-grow">
            <pw-icon name="search" />
            <input
              type="search"
              [value]="groupQuery()"
              (input)="groupQuery.set($any($event.target).value || '')"
              placeholder="Search Payment Groups By Name Or Code"
              aria-label="Search Payment Groups"
            />
          </label>
        </div>

        <section class="pw-panel">
          <header class="pw-panel-head">
            <div>
              <h2>Payment Groups</h2>
              <p>{{ filteredGroups().length }} Of {{ groups().length }} Groups</p>
            </div>
          </header>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Allow Partial</th>
                  <th>Min Payment</th>
                  <th>Active</th>
                </tr>
              </thead>
              <tbody>
                @for (row of filteredGroups(); track row.id) {
                  <tr>
                    <td>
                      <div class="pw-cell-stack">
                        <strong>{{ row.name }}</strong>
                        <span>{{ row.code }}</span>
                        @if (expandedGroupIds().has(row.id)) {
                          <ul class="pw-group-item-list">
                            @for (item of row.items; track item.id) {
                              <li>{{ item.name }} · {{ formatMoney(item.amountMinor, row.currency) }}</li>
                            }
                          </ul>
                        } @else if (row.items.length) {
                          <button
                            type="button"
                            class="pw-group-expand"
                            (click)="toggleGroupExpanded(row.id)"
                          >
                            Show {{ row.items.length }} Item{{ row.items.length === 1 ? '' : 's' }}
                          </button>
                        }
                        @if (expandedGroupIds().has(row.id)) {
                          <button
                            type="button"
                            class="pw-group-expand"
                            (click)="toggleGroupExpanded(row.id)"
                          >
                            Hide Items
                          </button>
                        }
                      </div>
                    </td>
                    <td>{{ row.items.length }}</td>
                    <td>{{ formatMoney(row.totalAmountMinor, row.currency) }}</td>
                    <td>{{ row.allowPartial ? 'Yes' : 'No' }}</td>
                    <td>
                      @if (row.minPaymentMinor > 0) {
                        {{ formatMoney(row.minPaymentMinor, row.currency) }}
                      } @else {
                        —
                      }
                    </td>
                    <td>
                      <span class="pw-pill" [attr.data-tone]="row.active ? 'positive' : null">
                        {{ row.active ? 'Active' : 'Inactive' }}
                      </span>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="pw-table-empty">No Payment Groups Match These Filters.</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (section() === 'invoices' && canViewInvoices()) {
        <section class="pw-kpi-grid" aria-label="Invoice Summary">
          <article class="pw-kpi" data-tone="green">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="card" /></span>
            <div class="pw-kpi-copy">
              <span>Invoices</span>
              <strong>{{ invoices().length }}</strong>
              <em>{{ openInvoiceCount() }} Awaiting Payment</em>
            </div>
          </article>
          <article class="pw-kpi" data-tone="mint">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="chart" /></span>
            <div class="pw-kpi-copy">
              <span>Billed</span>
              <strong>{{ formatMoney(invoiceTotal('all')) }}</strong>
              <em>All Invoices</em>
            </div>
          </article>
          <article class="pw-kpi" data-tone="gold">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="heart" /></span>
            <div class="pw-kpi-copy">
              <span>Collected</span>
              <strong>{{ formatMoney(invoiceTotal('paid')) }}</strong>
              <em>Settled Invoices</em>
            </div>
          </article>
          <article class="pw-kpi" data-tone="sky">
            <span class="pw-kpi-icon" aria-hidden="true"><pw-icon name="search" /></span>
            <div class="pw-kpi-copy">
              <span>Matching</span>
              <strong>{{ filteredInvoices().length }}</strong>
              <em>Current Filters</em>
            </div>
          </article>
        </section>

        <div class="pw-filters">
          <label class="pw-search pw-toolbar-grow">
            <pw-icon name="search" />
            <input
              type="search"
              [value]="invoiceQuery()"
              (input)="invoiceQuery.set($any($event.target).value || '')"
              placeholder="Search Invoices By Number Or Description"
              aria-label="Search Invoices"
            />
          </label>
          <select
            class="pw-filter"
            [value]="invoiceStatus()"
            (change)="invoiceStatus.set($any($event.target).value)"
            aria-label="Filter By Status"
          >
            <option value="all">All Status</option>
            <option value="open">Open</option>
            <option value="partial">Partial</option>
            <option value="paid">Paid</option>
            <option value="void">Void</option>
          </select>
        </div>

        <section class="pw-panel">
          <header class="pw-panel-head">
            <div>
              <h2>Fee Invoices</h2>
              <p>{{ filteredInvoices().length }} Of {{ invoices().length }} Invoices</p>
            </div>
          </header>
          <div class="pw-table-wrap">
            <table class="pw-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Description</th>
                  <th>Billed</th>
                  <th>Outstanding</th>
                  <th>Partial Rules</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (invoice of filteredInvoices(); track invoice.id) {
                  <tr>
                    <td>{{ invoice.invoiceNumber }}</td>
                    <td>{{ invoice.description }}</td>
                    <td>{{ formatMoney(invoice.amountMinor, invoice.currency) }}</td>
                    <td>
                      @if (invoice.status === 'paid') {
                        <span class="pw-hint" style="margin: 0">Settled</span>
                      } @else {
                        {{ formatMoney(outstandingOf(invoice), invoice.currency) }}
                      }
                    </td>
                    <td>
                      @if (invoice.minPaymentMinor != null && invoice.minPaymentMinor > 0) {
                        <span class="pw-hint" style="display: block; margin: 0">
                          Min {{ formatMoney(invoice.minPaymentMinor, invoice.currency) }}
                        </span>
                      }
                      <span class="pw-hint" style="display: block; margin: 0">
                        {{ invoice.allowPartial === false ? 'Full Payment Only' : 'Partial Allowed' }}
                      </span>
                    </td>
                    <td>
                      <span
                        class="pw-pill"
                        [attr.data-tone]="
                          invoice.status === 'paid'
                            ? 'positive'
                            : invoice.status === 'void'
                              ? 'danger'
                              : 'warning'
                        "
                      >
                        {{ statusLabel(invoice.status) }}
                      </span>
                    </td>
                    <td>
                      @if (invoice.status !== 'paid' && invoice.status !== 'void') {
                        <div class="pw-cell-actions">
                          @if (canRecordCash()) {
                            <button
                              type="button"
                              class="pw-button pw-button-secondary"
                              (click)="openCashModal(invoice)"
                            >
                              Record Cash
                            </button>
                          }
                          @if (
                            auth.hasPermission('fees.checkout.initiate') &&
                            onlineCheckoutEnabled()
                          ) {
                            <button
                              type="button"
                              class="pw-button pw-button-secondary"
                              (click)="checkoutInvoice(invoice)"
                            >
                              Pay Online
                            </button>
                          }
                        </div>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="7" class="pw-table-empty">No Invoices Match These Filters.</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (section() === 'methods' && canViewMethods()) {
        <section class="pw-panel">
          <header class="pw-panel-head">
            <div>
              <h2>Institution Payment Methods</h2>
              <p>Choose How Families And Cashiers Can Settle Fees.</p>
            </div>
          </header>
          <div class="pw-method-grid">
            @for (method of methods(); track method.id) {
              <article class="pw-method-card" [class.is-off]="!method.enabled">
                <div class="pw-method-top">
                  <div>
                    <strong>{{ method.label }}</strong>
                    <span>{{ methodTypeLabel(method.methodType) }}</span>
                  </div>
                  <span class="pw-pill" [attr.data-tone]="method.enabled ? 'positive' : null">
                    {{ method.enabled ? 'Enabled' : 'Disabled' }}
                  </span>
                </div>
                @if (method.methodType === 'bank_transfer') {
                  <div class="pw-method-fields">
                    <p class="pw-hint" style="margin: 0">
                      {{ method.details.bankName || 'Bank Name Not Set' }}
                      @if (method.details.accountNumber) {
                        · {{ method.details.accountNumber }}
                      }
                    </p>
                    @if (method.details.accountName) {
                      <p class="pw-hint" style="margin: 0">{{ method.details.accountName }}</p>
                    }
                  </div>
                }
                @if (method.methodType === 'pos') {
                  <p class="pw-hint" style="margin: 0">
                    {{ method.details.provider || 'POS Provider' }}
                    @if (method.details.terminalId) {
                      · Terminal {{ method.details.terminalId }}
                    }
                  </p>
                }
                @if (method.methodType === 'online') {
                  <p class="pw-hint" style="margin: 0">
                    {{ method.details.provider === 'paystack' ? 'Paystack Checkout' : 'Online Provider' }}
                    · {{ checkoutConfig()?.configured ? 'Provider Ready' : 'Provider Keys Missing' }}
                  </p>
                }
                @if (auth.hasPermission('fees.methods.manage')) {
                  <div class="pw-cell-actions">
                    <button type="button" class="pw-button pw-button-secondary" (click)="editMethod(method)">
                      Edit Method
                    </button>
                    <button
                      type="button"
                      class="pw-button pw-button-secondary"
                      (click)="toggleMethod(method)"
                      [disabled]="busy()"
                    >
                      {{ method.enabled ? 'Disable' : 'Enable' }}
                    </button>
                  </div>
                }
              </article>
            } @empty {
              <div class="pw-empty" style="grid-column: 1 / -1">
                <strong>No Payment Methods Yet</strong>
                <p>Add Cash, Bank Transfer, POS, Or Online Checkout For This School.</p>
              </div>
            }
          </div>
        </section>
      }

      @if (section() === 'settings' && canViewSettings()) {
        <section class="pw-panel">
          <header class="pw-panel-head">
            <div>
              <h2>Payment Settings</h2>
              <p>Defaults Used When Creating Invoices And Accepting Payments.</p>
            </div>
            @if (auth.hasPermission('settings.values.update')) {
              <button
                type="button"
                class="pw-button pw-button-primary"
                (click)="saveSettings()"
                [disabled]="settingsForm.invalid || busy()"
              >
                {{ busy() ? 'Saving…' : 'Save Settings' }}
              </button>
            }
          </header>
          <form class="pw-settings-form" [formGroup]="settingsForm" (ngSubmit)="saveSettings()">
            <label class="pw-field">
              <span>Fee Currency</span>
              <input formControlName="currency" maxlength="3" placeholder="NGN" />
            </label>
            <label class="pw-field">
              <span>Invoice Due Days</span>
              <input type="number" min="0" formControlName="dueDays" />
            </label>
            <label class="pw-field">
              <span>Receipt Prefix</span>
              <input formControlName="receiptPrefix" maxlength="16" placeholder="INV" />
            </label>
            <label class="pw-check-row pw-field-wide">
              <input type="checkbox" formControlName="allowPartial" />
              <span>Allow Partial Payments</span>
            </label>
            <label class="pw-check-row pw-field-wide">
              <input type="checkbox" formControlName="onlineCheckout" />
              <span>Enable Online Checkout</span>
            </label>
            <fieldset class="pw-field-wide pw-channel-fieldset">
              <legend>Paystack Channels</legend>
              <p class="pw-fieldset-hint">Parents And Staff See These Options In The Inline Checkout.</p>
              <div class="pw-channel-grid">
                <label class="pw-check-row">
                  <input type="checkbox" formControlName="channelCard" />
                  <span>Card</span>
                </label>
                <label class="pw-check-row">
                  <input type="checkbox" formControlName="channelBank" />
                  <span>Bank</span>
                </label>
                <label class="pw-check-row">
                  <input type="checkbox" formControlName="channelUssd" />
                  <span>USSD</span>
                </label>
                <label class="pw-check-row">
                  <input type="checkbox" formControlName="channelBankTransfer" />
                  <span>Bank Transfer</span>
                </label>
                <label class="pw-check-row">
                  <input type="checkbox" formControlName="channelQr" />
                  <span>QR</span>
                </label>
                <label class="pw-check-row">
                  <input type="checkbox" formControlName="channelMobileMoney" />
                  <span>Mobile Money</span>
                </label>
              </div>
            </fieldset>
          </form>
          <p class="pw-provider-note">
            Online Checkout Opens Paystack Inline On This Page (Access Code Resume). Webhooks Settle
            Successful Charges At <code>/api/v1/webhooks/paystack</code>.
            @if (checkoutConfig(); as cfg) {
              Status: {{ cfg.configured ? 'Configured' : 'Not Configured' }}.
            }
            Manage Broader School Policies In
            <a routerLink="/settings">Settings</a>.
          </p>
        </section>
      }
    </div>

    <pw-modal
      [open]="modal() === 'structure'"
      title="New fee structure"
      subtitle="Add a billable catalogue item for invoices."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="structureForm" (ngSubmit)="createFeeStructure()">
        <div class="pw-modal-content">
          <div class="pw-form-grid">
            <label class="pw-field">
              <span>Code</span>
              <input formControlName="code" placeholder="tuition-term" (blur)="normalizeStructureCode()" />
            </label>
            <label class="pw-field">
              <span>Name</span>
              <input formControlName="name" placeholder="Tuition" />
            </label>
            <label class="pw-field">
              <span>Amount ({{ currencyCode() }})</span>
              <input type="number" min="0" step="1" formControlName="amountMajor" />
            </label>
            <label class="pw-field">
              <span>Frequency</span>
              <select formControlName="frequency">
                <option value="once">Once</option>
                <option value="term">Per term</option>
                <option value="session">Per session</option>
                <option value="month">Monthly</option>
              </select>
            </label>
          </div>
        </div>
        <div class="pw-modal-footer">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button type="submit" class="pw-button pw-button-primary" [disabled]="structureForm.invalid || busy()">
            Save structure
          </button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'group'"
      title="New payment group"
      subtitle="Bundle line items into one assignable fee."
      size="lg"
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="groupForm" (ngSubmit)="createPaymentGroup()">
        <div class="pw-modal-content">
          <div class="pw-form-grid">
            <label class="pw-field pw-span-2">
              <span>Group name</span>
              <input formControlName="name" placeholder="First Term Fees" />
            </label>
            <label class="pw-field">
              <span>Minimum payment ({{ currencyCode() }})</span>
              <input type="number" min="0" step="1" formControlName="minPaymentMajor" />
              <span class="pw-field-hint">Leave 0 when no minimum applies</span>
            </label>
            <label class="pw-check-row">
              <input type="checkbox" formControlName="allowPartial" />
              <span>Allow partial payments</span>
            </label>
          </div>
          <section class="pw-modal-section" aria-label="Line items">
            <div class="pw-modal-section-head">
              <h3>Line items</h3>
              <p>{{ groupItemDrafts().length }} item{{ groupItemDrafts().length === 1 ? '' : 's' }}</p>
            </div>
            <div class="pw-item-rows">
              @for (item of groupItemDrafts(); track $index; let idx = $index) {
                <div class="pw-item-row">
                  <label class="pw-field">
                    <span>Name</span>
                    <input
                      [value]="item.name"
                      (input)="updateGroupItemDraft(idx, 'name', $any($event.target).value)"
                      placeholder="Tuition"
                    />
                  </label>
                  <label class="pw-field">
                    <span>Amount</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      [value]="item.amountMajor"
                      (input)="updateGroupItemDraft(idx, 'amountMajor', $any($event.target).value)"
                    />
                  </label>
                  <button
                    type="button"
                    class="pw-button pw-button-secondary"
                    (click)="removeGroupItemDraft(idx)"
                    [disabled]="groupItemDrafts().length < 2"
                    aria-label="Remove item"
                  >
                    Remove
                  </button>
                </div>
              }
            </div>
            <div class="pw-modal-inline-actions pw-modal-inline-actions-start">
              <button type="button" class="pw-button pw-button-secondary" (click)="addGroupItemDraft()">
                Add item
              </button>
            </div>
          </section>
        </div>
        <div class="pw-modal-footer">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button
            class="pw-button pw-button-primary"
            type="submit"
            [disabled]="groupForm.invalid || !groupItemDraftsValid() || busy()"
          >
            {{ busy() ? 'Saving…' : 'Save group' }}
          </button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'assign'"
      title="Assign payment"
      subtitle="Issue group invoices to students or cohorts."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="assignForm" (ngSubmit)="assignPaymentGroup()">
        <div class="pw-modal-content">
          <div class="pw-form-grid">
            <label class="pw-field pw-span-2">
              <span>Payment group</span>
              <select formControlName="groupId">
                <option value="">Select group</option>
                @for (group of groups(); track group.id) {
                  <option [value]="group.id">
                    {{ group.name }} · {{ formatMoney(group.totalAmountMinor, group.currency) }}
                  </option>
                }
              </select>
            </label>
            <label class="pw-field">
              <span>Target type</span>
              <select formControlName="targetType" (change)="onAssignTargetTypeChange()">
                <option value="student">Student</option>
                <option value="class">Class</option>
                <option value="section">Section</option>
                <option value="branch">Whole branch</option>
              </select>
            </label>
            <label class="pw-field">
              <span>Due date</span>
              <input type="date" formControlName="dueOn" />
            </label>
            @if (assignForm.controls.targetType.value !== 'branch') {
              <label class="pw-field pw-span-2">
                <span>{{ assignTargetLabel() }}</span>
                <select formControlName="targetId">
                  <option value="">Select target</option>
                  @if (assignForm.controls.targetType.value === 'student') {
                    @for (student of students(); track student.id) {
                      <option [value]="student.id">
                        {{ student.admissionNumber }} · {{ student.firstName }} {{ student.lastName }}
                      </option>
                    }
                  }
                  @if (assignForm.controls.targetType.value === 'section') {
                    @for (section of sections(); track section.id) {
                      <option [value]="section.id">{{ section.name }}</option>
                    }
                  }
                  @if (assignForm.controls.targetType.value === 'class') {
                    @for (classRow of classes(); track classRow.id) {
                      <option [value]="classRow.id">{{ classRow.name }}</option>
                    }
                  }
                </select>
              </label>
            }
          </div>
        </div>
        <div class="pw-modal-footer">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button
            class="pw-button pw-button-primary"
            type="submit"
            [disabled]="assignForm.invalid || busy()"
          >
            {{ busy() ? 'Assigning…' : 'Assign group' }}
          </button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'cash'"
      title="Record cash payment"
      subtitle="Apply a cash collection against this invoice."
      size="sm"
      (closed)="closeModal()"
    >
      @if (cashInvoice(); as invoice) {
        <form class="pw-form" [formGroup]="cashForm" (ngSubmit)="submitCashPayment()">
          <div class="pw-modal-content">
            <p class="pw-modal-context">
              <strong>{{ invoice.invoiceNumber }}</strong>
              <span>{{ invoice.description }}</span>
            </p>
            <p class="pw-modal-context">
              Billed {{ formatMoney(invoice.amountMinor, invoice.currency) }}
              · Paid {{ formatMoney(invoice.paidMinor ?? 0, invoice.currency) }}
              · Due {{ formatMoney(outstandingOf(invoice), invoice.currency) }}
            </p>
            <label class="pw-field">
              <span>Amount to collect ({{ currencyCode() }})</span>
              <input type="number" min="0" step="1" formControlName="amountMajor" />
              <span class="pw-field-hint">
                Defaults to the outstanding balance.
                @if (invoice.allowPartial === false) {
                  Full payment of the outstanding balance is required.
                } @else if (invoice.minPaymentMinor && invoice.minPaymentMinor > 0) {
                  Minimum {{ formatMoney(invoice.minPaymentMinor, invoice.currency) }} when paying partially.
                }
              </span>
            </label>
          </div>
          <div class="pw-modal-footer">
            <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
            <button
              class="pw-button pw-button-primary"
              type="submit"
              [disabled]="cashForm.invalid || busy()"
            >
              {{ busy() ? 'Saving…' : 'Record payment' }}
            </button>
          </div>
        </form>
      }
    </pw-modal>

    <pw-modal
      [open]="modal() === 'invoice'"
      title="Create invoice"
      subtitle="Bill a student or campus charge against the working branch."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="invoiceForm" (ngSubmit)="createInvoice()">
        <div class="pw-modal-content">
          <div class="pw-form-grid">
            <label class="pw-field">
              <span>Fee structure</span>
              <select formControlName="structureId" (change)="onStructurePick()">
                <option value="">Custom amount</option>
                @for (row of structures(); track row.id) {
                  <option [value]="row.id">{{ row.name }} · {{ formatMoney(row.amountMinor, row.currency) }}</option>
                }
              </select>
            </label>
            <label class="pw-field">
              <span>Student</span>
              <select formControlName="studentId">
                <option value="">No student link</option>
                @for (student of students(); track student.id) {
                  <option [value]="student.id">
                    {{ student.admissionNumber }} · {{ student.firstName }} {{ student.lastName }}
                  </option>
                }
              </select>
            </label>
            <label class="pw-field pw-span-2">
              <span>Description</span>
              <input formControlName="description" placeholder="Tuition Fee · First Term" />
            </label>
            <label class="pw-field">
              <span>Amount ({{ currencyCode() }})</span>
              <input type="number" min="0" step="0.01" formControlName="amountMajor" />
            </label>
            <label class="pw-field">
              <span>Due date</span>
              <input type="date" formControlName="dueOn" />
            </label>
          </div>
        </div>
        <div class="pw-modal-footer">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button
            class="pw-button pw-button-primary"
            type="submit"
            [disabled]="invoiceForm.invalid || busy()"
          >
            {{ busy() ? 'Creating…' : 'Create invoice' }}
          </button>
        </div>
      </form>
    </pw-modal>

    <pw-modal
      [open]="modal() === 'method'"
      [title]="editingMethodId() ? 'Edit method' : 'Add method'"
      subtitle="How this institution accepts fee payments."
      (closed)="closeModal()"
    >
      <form class="pw-form" [formGroup]="methodForm" (ngSubmit)="saveMethod()">
        <div class="pw-modal-content">
          <div class="pw-form-grid">
            <label class="pw-field">
              <span>Method label</span>
              <input formControlName="label" placeholder="Main School Account" />
            </label>
            <label class="pw-field">
              <span>Method type</span>
              <select formControlName="methodType">
                <option value="cash">Cash desk</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="pos">POS terminal</option>
                <option value="online">Online checkout</option>
              </select>
            </label>
            @if (methodForm.controls.methodType.value === 'bank_transfer') {
              <label class="pw-field">
                <span>Bank name</span>
                <input formControlName="bankName" />
              </label>
              <label class="pw-field">
                <span>Account name</span>
                <input formControlName="accountName" />
              </label>
              <label class="pw-field">
                <span>Account number</span>
                <input formControlName="accountNumber" />
              </label>
              <label class="pw-field pw-span-2">
                <span>Payment instructions</span>
                <input formControlName="instructions" placeholder="Use student admission number as narration" />
              </label>
            }
            @if (methodForm.controls.methodType.value === 'pos') {
              <label class="pw-field">
                <span>POS provider</span>
                <input formControlName="provider" placeholder="Paystack Terminal" />
              </label>
              <label class="pw-field">
                <span>Terminal ID</span>
                <input formControlName="terminalId" />
              </label>
            }
            @if (methodForm.controls.methodType.value === 'online') {
              <label class="pw-field pw-span-2">
                <span>Checkout provider</span>
                <select formControlName="provider">
                  <option value="paystack">Paystack</option>
                </select>
              </label>
            }
            <label class="pw-check-row pw-span-2">
              <input type="checkbox" formControlName="enabled" />
              <span>Enabled for collections</span>
            </label>
          </div>
        </div>
        <div class="pw-modal-footer">
          <button type="button" class="pw-button pw-button-secondary" (click)="closeModal()">Cancel</button>
          <button
            class="pw-button pw-button-primary"
            type="submit"
            [disabled]="methodForm.invalid || busy()"
          >
            {{ busy() ? 'Saving…' : 'Save method' }}
          </button>
        </div>
      </form>
    </pw-modal>
  `,
})
export class FeesPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly paystackCheckout = inject(PaystackCheckoutService);
  private readonly confirm = inject(ConfirmService);
  readonly auth = inject(AuthService);
  readonly branches = inject(BranchContextService);
  readonly notice = signal('');

  readonly section = signal<FeesSection>('structures');
  readonly structures = signal<FeeStructure[]>([]);
  readonly groups = signal<FeePaymentGroup[]>([]);
  readonly invoices = signal<FeeInvoice[]>([]);
  readonly methods = signal<PaymentMethod[]>([]);
  readonly students = signal<StudentOption[]>([]);
  readonly sections = signal<SectionOption[]>([]);
  readonly classes = signal<ClassOption[]>([]);
  readonly checkoutConfig = signal<CheckoutConfig | null>(null);
  readonly groupQuery = signal('');
  readonly expandedGroupIds = signal(new Set<string>());
  readonly groupItemDrafts = signal<Array<{ name: string; amountMajor: number }>>([
    { name: 'Tuition', amountMajor: 0 },
  ]);
  readonly invoiceQuery = signal('');
  readonly invoiceStatus = signal('all');
  readonly error = signal('');
  readonly busy = signal(false);
  readonly modal = signal<'group' | 'assign' | 'invoice' | 'method' | 'cash' | 'structure' | null>(null);
  readonly editingMethodId = signal<string | null>(null);
  readonly cashInvoice = signal<FeeInvoice | null>(null);

  readonly canViewStructures = computed(
    () => this.auth.hasPermission('fees.structures.view') || this.auth.hasPermission('fees.structures.manage'),
  );
  readonly canViewInvoices = computed(
    () => this.auth.hasPermission('fees.invoices.view') || this.auth.hasPermission('fees.invoices.manage'),
  );
  readonly canViewMethods = computed(
    () => this.auth.hasPermission('fees.methods.view') || this.auth.hasPermission('fees.methods.manage'),
  );
  readonly canViewSettings = computed(() => this.auth.hasPermission('settings.values.view'));

  readonly filteredGroups = computed(() => {
    const q = this.groupQuery().trim().toLowerCase();
    return this.groups().filter((row) => !q || `${row.code} ${row.name}`.toLowerCase().includes(q));
  });

  readonly filteredInvoices = computed(() => {
    const q = this.invoiceQuery().trim().toLowerCase();
    const status = this.invoiceStatus();
    return this.invoices().filter(
      (row) =>
        (status === 'all' || row.status === status) &&
        (!q || `${row.invoiceNumber} ${row.description}`.toLowerCase().includes(q)),
    );
  });

  readonly activeGroupCount = computed(() => this.groups().filter((row) => row.active).length);
  readonly openInvoiceCount = computed(
    () => this.invoices().filter((row) => row.status !== 'paid' && row.status !== 'void').length,
  );
  readonly paidInvoiceCount = computed(
    () => this.invoices().filter((row) => row.status === 'paid').length,
  );
  readonly collectibleInvoices = computed(() =>
    this.invoices().filter(
      (row) => row.status !== 'paid' && row.status !== 'void' && this.outstandingOf(row) > 0,
    ),
  );
  readonly openInvoiceAmountMinor = computed(() =>
    this.collectibleInvoices().reduce((sum, row) => sum + this.outstandingOf(row), 0),
  );
  readonly onlineCheckoutEnabled = computed(() => this.settingsForm.controls.onlineCheckout.value);

  readonly structureForm = this.fb.nonNullable.group({
    code: ['', Validators.required],
    name: ['', Validators.required],
    amountMajor: [0, [Validators.required, Validators.min(0)]],
    frequency: ['term' as 'once' | 'term' | 'session' | 'month', Validators.required],
  });

  readonly groupForm = this.fb.nonNullable.group({
    name: ['First Term Fees', Validators.required],
    allowPartial: [true],
    minPaymentMajor: [0, [Validators.required, Validators.min(0)]],
  });

  readonly assignForm = this.fb.nonNullable.group({
    groupId: ['', Validators.required],
    targetType: ['student' as 'student' | 'class' | 'section' | 'branch', Validators.required],
    targetId: [''],
    dueOn: ['', Validators.required],
  });

  readonly cashForm = this.fb.nonNullable.group({
    amountMajor: [0, [Validators.required, Validators.min(0.01)]],
  });

  readonly invoiceForm = this.fb.nonNullable.group({
    structureId: [''],
    studentId: [''],
    description: ['Tuition Fee', Validators.required],
    amountMajor: [0, [Validators.required, Validators.min(0)]],
    dueOn: [''],
  });

  readonly methodForm = this.fb.nonNullable.group({
    label: ['', Validators.required],
    methodType: ['bank_transfer' as PaymentMethod['methodType'], Validators.required],
    enabled: [true],
    bankName: [''],
    accountName: [''],
    accountNumber: [''],
    instructions: [''],
    provider: ['paystack'],
    terminalId: [''],
  });

  readonly settingsForm = this.fb.nonNullable.group({
    currency: ['NGN', [Validators.required, Validators.minLength(3), Validators.maxLength(3)]],
    dueDays: [14, [Validators.required, Validators.min(0)]],
    receiptPrefix: ['INV', Validators.required],
    allowPartial: [true],
    onlineCheckout: [true],
    channelCard: [true],
    channelBank: [true],
    channelUssd: [true],
    channelBankTransfer: [true],
    channelQr: [true],
    channelMobileMoney: [true],
  });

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
    const section = this.route.snapshot.queryParamMap.get('section') as FeesSection | null;
    if (
      section &&
      ['catalog', 'structures', 'collections', 'invoices', 'methods', 'settings'].includes(section)
    ) {
      this.section.set(section);
    } else {
      this.section.set(this.defaultSection());
    }
    const reference =
      this.route.snapshot.queryParamMap.get('reference') ||
      this.route.snapshot.queryParamMap.get('trxref');
    if (
      reference &&
      (this.auth.hasPermission('fees.checkout.verify') ||
        this.auth.hasPermission('fees.checkout.initiate'))
    ) {
      this.section.set('collections');
      this.verifyCheckoutReference(reference);
    }
  }

  sectionSubtitle() {
    const map: Record<FeesSection, string> = {
      catalog: 'Define billable fee structures used on invoices.',
      structures: 'Bundle fee items into groups and assign them to students.',
      collections: 'Collect open invoice balances at the cash desk or online.',
      invoices: 'Issue, collect, and track student or campus fee invoices.',
      methods: 'Configure how this institution accepts fee payments.',
      settings: 'Set currency, due dates, receipt prefix, and checkout rules.',
    };
    return map[this.section()];
  }

  setSection(section: FeesSection) {
    this.section.set(section);
  }

  currencyCode() {
    return (this.settingsForm.controls.currency.value || 'NGN').toUpperCase();
  }

  formatMoney(amountMinor: number, currency = this.currencyCode()) {
    try {
      return new Intl.NumberFormat('en-NG', {
        style: 'currency',
        currency: currency || 'NGN',
        maximumFractionDigits: 0,
        minimumFractionDigits: 0,
      }).format(Math.round(amountMinor / 100));
    } catch {
      return `${Math.round(amountMinor / 100)} ${currency || 'NGN'}`;
    }
  }

  groupCatalogueTotal() {
    return this.groups().reduce((sum, row) => sum + row.totalAmountMinor, 0);
  }

  toggleGroupExpanded(groupId: string) {
    const next = new Set(this.expandedGroupIds());
    if (next.has(groupId)) {
      next.delete(groupId);
    } else {
      next.add(groupId);
    }
    this.expandedGroupIds.set(next);
  }

  groupItemDraftsValid() {
    return this.groupItemDrafts().every(
      (row) => row.name.trim().length >= 2 && Number(row.amountMajor) >= 0,
    );
  }

  addGroupItemDraft() {
    this.groupItemDrafts.update((rows) => [...rows, { name: '', amountMajor: 0 }]);
  }

  removeGroupItemDraft(index: number) {
    this.groupItemDrafts.update((rows) => rows.filter((_, idx) => idx !== index));
  }

  updateGroupItemDraft(index: number, field: 'name' | 'amountMajor', value: string) {
    this.groupItemDrafts.update((rows) =>
      rows.map((row, idx) =>
        idx === index
          ? {
              ...row,
              [field]: field === 'amountMajor' ? Number(value) || 0 : value,
            }
          : row,
      ),
    );
  }

  assignTargetLabel() {
    const map: Record<string, string> = {
      student: 'Student',
      class: 'Class',
      section: 'Section',
      branch: 'Branch',
    };
    return map[this.assignForm.controls.targetType.value] || 'Target';
  }

  onAssignTargetTypeChange() {
    this.assignForm.patchValue({ targetId: '' });
    const type = this.assignForm.controls.targetType.value;
    const target = this.assignForm.controls.targetId;
    if (type === 'branch') {
      target.clearValidators();
    } else {
      target.setValidators(Validators.required);
    }
    target.updateValueAndValidity();
  }

  invoiceTotal(scope: 'all' | 'paid') {
    return this.invoices()
      .filter((row) => (scope === 'paid' ? row.status === 'paid' : true))
      .reduce((sum, row) => sum + row.amountMinor, 0);
  }

  frequencyLabel(value: string) {
    const map: Record<string, string> = {
      once: 'Once',
      term: 'Per Term',
      session: 'Per Session',
      month: 'Monthly',
    };
    return map[value] || value;
  }

  statusLabel(value: string) {
    const map: Record<string, string> = {
      open: 'Open',
      partial: 'Partial',
      paid: 'Paid',
      void: 'Void',
    };
    return map[value] || value;
  }

  methodTypeLabel(value: PaymentMethod['methodType']) {
    const map: Record<PaymentMethod['methodType'], string> = {
      cash: 'Cash Desk',
      bank_transfer: 'Bank Transfer',
      pos: 'POS Terminal',
      online: 'Online Checkout',
    };
    return map[value];
  }

  openModal(kind: 'group' | 'assign' | 'invoice' | 'method' | 'structure') {
    this.error.set('');
    if (kind === 'structure') {
      this.structureForm.reset({
        code: '',
        name: '',
        amountMajor: 0,
        frequency: 'term',
      });
    }
    if (kind === 'group') {
      this.groupForm.reset({ name: 'First Term Fees', allowPartial: true, minPaymentMajor: 0 });
      this.groupItemDrafts.set([{ name: 'Tuition', amountMajor: 0 }]);
    }
    if (kind === 'assign') {
      const due = new Date();
      due.setDate(due.getDate() + Number(this.settingsForm.controls.dueDays.value || 14));
      this.assignForm.reset({
        groupId: '',
        targetType: 'student',
        targetId: '',
        dueOn: due.toISOString().slice(0, 10),
      });
      this.onAssignTargetTypeChange();
    }
    if (kind === 'invoice') {
      const due = new Date();
      due.setDate(due.getDate() + Number(this.settingsForm.controls.dueDays.value || 14));
      this.invoiceForm.reset({
        structureId: '',
        studentId: '',
        description: 'Tuition Fee',
        amountMajor: 0,
        dueOn: due.toISOString().slice(0, 10),
      });
    }
    if (kind === 'method') {
      this.editingMethodId.set(null);
      this.methodForm.reset({
        label: 'Bank Transfer',
        methodType: 'bank_transfer',
        enabled: true,
        bankName: '',
        accountName: '',
        accountNumber: '',
        instructions: 'Use Student Admission Number As Narration',
        provider: 'paystack',
        terminalId: '',
      });
    }
    this.modal.set(kind);
  }

  editMethod(method: PaymentMethod) {
    this.editingMethodId.set(method.id);
    this.methodForm.reset({
      label: method.label,
      methodType: method.methodType,
      enabled: method.enabled,
      bankName: method.details.bankName || '',
      accountName: method.details.accountName || '',
      accountNumber: method.details.accountNumber || '',
      instructions: method.details.instructions || '',
      provider: method.details.provider || 'paystack',
      terminalId: method.details.terminalId || '',
    });
    this.modal.set('method');
  }

  closeModal() {
    this.modal.set(null);
    this.editingMethodId.set(null);
    this.cashInvoice.set(null);
  }

  canRecordCash() {
    return (
      this.auth.hasPermission('fees.payments.record') ||
      this.auth.hasPermission('fees.invoices.manage')
    );
  }

  outstandingOf(invoice: Pick<FeeInvoice, 'amountMinor' | 'paidMinor' | 'outstandingMinor'>) {
    if (invoice.outstandingMinor != null) {
      return Math.max(0, Number(invoice.outstandingMinor));
    }
    return Math.max(0, Number(invoice.amountMinor || 0) - Number(invoice.paidMinor || 0));
  }

  openCashModal(invoice: FeeInvoice) {
    this.error.set('');
    this.cashInvoice.set(invoice);
    const outstanding = this.outstandingOf(invoice);
    const defaultMajor = Math.round(outstanding / 100);
    this.cashForm.reset({ amountMajor: defaultMajor > 0 ? defaultMajor : 0 });
    this.modal.set('cash');
  }

  onStructurePick() {
    const id = this.invoiceForm.controls.structureId.value;
    const row = this.structures().find((item) => item.id === id);
    if (!row) {
      return;
    }
    this.invoiceForm.patchValue({
      description: row.name,
      amountMajor: row.amountMinor / 100,
    });
  }

  normalizeStructureCode() {
    const code = this.structureForm.controls.code.value || this.structureForm.controls.name.value;
    if (!code) return;
    this.structureForm.patchValue({ code: slugifyCode(code) }, { emitEvent: false });
  }

  createFeeStructure() {
    const branchId = this.branches.branchId();
    if (!branchId || this.structureForm.invalid) {
      return;
    }
    this.normalizeStructureCode();
    const raw = this.structureForm.getRawValue();
    this.busy.set(true);
    this.error.set('');
    this.http
      .post(`${API_BASE}/tenant/fees/structures`, {
        branchId,
        code: raw.code,
        name: raw.name,
        amountMinor: Math.round(Number(raw.amountMajor) * 100),
        currency: this.currencyCode(),
        frequency: raw.frequency,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.notice.set('Fee structure created.');
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message || 'Could not create fee structure');
        },
      });
  }

  createPaymentGroup() {
    const branchId = this.branches.branchId();
    if (!branchId || this.groupForm.invalid || !this.groupItemDraftsValid()) {
      return;
    }
    const raw = this.groupForm.getRawValue();
    const items = this.groupItemDrafts().map((row, index) => ({
      name: row.name.trim(),
      amountMinor: Math.round(Number(row.amountMajor) * 100),
      sortOrder: (index + 1) * 10,
    }));
    if (!items.length || items.some((item) => item.name.length < 2)) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.http
      .post(`${API_BASE}/tenant/fees/groups`, {
        branchId,
        code: slugifyCode(raw.name).slice(0, 64) || `fee-${Date.now()}`,
        name: raw.name.trim(),
        currency: this.currencyCode(),
        allowPartial: raw.allowPartial,
        minPaymentMinor: Math.round(Number(raw.minPaymentMajor) * 100),
        items,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(this.readError(err, 'Could Not Save Payment Group'));
        },
      });
  }

  assignPaymentGroup() {
    const branchId = this.branches.branchId();
    if (!branchId || this.assignForm.invalid) {
      return;
    }
    const raw = this.assignForm.getRawValue();
    if (raw.targetType !== 'branch' && !raw.targetId) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.http
      .post(`${API_BASE}/tenant/fees/groups/assign`, {
        branchId,
        groupId: raw.groupId,
        targetType: raw.targetType,
        targetId: raw.targetType === 'branch' ? null : raw.targetId,
        dueOn: raw.dueOn,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
          if (this.canViewInvoices()) {
            this.section.set('invoices');
          }
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(this.readError(err, 'Could Not Assign Payment Group'));
        },
      });
  }

  async submitCashPayment() {
    const invoice = this.cashInvoice();
    const branchId = this.branches.branchId();
    if (!invoice || !branchId || this.cashForm.invalid) {
      return;
    }
    const amountMajor = Number(this.cashForm.controls.amountMajor.value);
    const ok = await this.confirm.ask({
      title: 'Record cash payment?',
      message: `Post ${this.formatMoney(Math.round(amountMajor * 100), invoice.currency)} against invoice ${invoice.invoiceNumber}.`,
      confirmLabel: 'Record payment',
      tone: 'warning',
    });
    if (!ok) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.http
      .post(`${API_BASE}/tenant/fees/payments`, {
        invoiceId: invoice.id,
        branchId: invoice.branchId || branchId,
        amountMinor: Math.round(amountMajor * 100),
        currency: invoice.currency || this.currencyCode(),
        method: 'cash',
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(this.readError(err, 'Could Not Record Cash Payment'));
        },
      });
  }

  createInvoice() {
    const branchId = this.branches.branchId();
    if (!branchId || this.invoiceForm.invalid) {
      return;
    }
    const raw = this.invoiceForm.getRawValue();
    this.busy.set(true);
    this.error.set('');
    this.http
      .post(`${API_BASE}/tenant/fees/invoices`, {
        branchId,
        studentId: raw.studentId || undefined,
        structureId: raw.structureId || undefined,
        description: raw.description.trim(),
        amountMinor: Math.round(Number(raw.amountMajor) * 100),
        currency: this.currencyCode(),
        dueOn: raw.dueOn || undefined,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(this.readError(err, 'Could Not Create Invoice'));
        },
      });
  }

  saveMethod() {
    if (this.methodForm.invalid) {
      return;
    }
    const raw = this.methodForm.getRawValue();
    this.busy.set(true);
    this.error.set('');
    this.http
      .post(`${API_BASE}/tenant/fees/methods`, {
        id: this.editingMethodId() || undefined,
        methodType: raw.methodType,
        label: raw.label.trim(),
        enabled: raw.enabled,
        details: {
          bankName: raw.bankName.trim() || undefined,
          accountName: raw.accountName.trim() || undefined,
          accountNumber: raw.accountNumber.trim() || undefined,
          instructions: raw.instructions.trim() || undefined,
          provider: raw.provider.trim() || undefined,
          terminalId: raw.terminalId.trim() || undefined,
        },
        sortOrder:
          raw.methodType === 'cash'
            ? 10
            : raw.methodType === 'bank_transfer'
              ? 20
              : raw.methodType === 'pos'
                ? 30
                : 40,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.closeModal();
          this.reload();
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(this.readError(err, 'Could Not Save Payment Method'));
        },
      });
  }

  toggleMethod(method: PaymentMethod) {
    this.busy.set(true);
    this.error.set('');
    this.http
      .post(`${API_BASE}/tenant/fees/methods`, {
        id: method.id,
        methodType: method.methodType,
        label: method.label,
        enabled: !method.enabled,
        details: method.details,
        sortOrder: method.sortOrder,
        branchId: method.branchId,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.reload();
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(this.readError(err, 'Could Not Update Payment Method'));
        },
      });
  }

  async saveSettings() {
    if (!this.auth.hasPermission('settings.values.update') || this.settingsForm.invalid) {
      return;
    }
    const raw = this.settingsForm.getRawValue();
    const channels = [
      raw.channelCard ? 'card' : null,
      raw.channelBank ? 'bank' : null,
      raw.channelUssd ? 'ussd' : null,
      raw.channelBankTransfer ? 'bank_transfer' : null,
      raw.channelQr ? 'qr' : null,
      raw.channelMobileMoney ? 'mobile_money' : null,
    ].filter((value): value is string => Boolean(value));
    if (!channels.length) {
      this.error.set('Select At Least One Paystack Channel');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await Promise.all(
        [
          { key: 'fees.currency', value: raw.currency.trim().toUpperCase() },
          { key: 'fees.invoice_due_days', value: Number(raw.dueDays) },
          { key: 'fees.receipt_prefix', value: raw.receiptPrefix.trim().toUpperCase() },
          { key: 'fees.allow_partial_payments', value: Boolean(raw.allowPartial) },
          { key: 'fees.online_checkout_enabled', value: Boolean(raw.onlineCheckout) },
          { key: 'fees.paystack_channels', value: channels },
        ].map(({ key, value }) =>
          firstValueFrom(
            this.http.put(`${API_BASE}/tenant/settings/${encodeURIComponent(key)}`, {
              value,
              scopeType: 'tenant',
              scopeId: null,
            }),
          ),
        ),
      );
      this.reloadSettings();
    } catch (err: unknown) {
      this.error.set(this.readError(err, 'Could Not Save Payment Settings'));
    } finally {
      this.busy.set(false);
    }
  }

  async checkoutInvoice(invoice: FeeInvoice) {
    const email = this.auth.user()?.email;
    if (!email) {
      this.error.set('Signed-In Staff Email Is Required For Online Checkout');
      return;
    }
    const due = this.outstandingOf(invoice);
    if (due <= 0) {
      this.error.set('Invoice Has No Outstanding Balance');
      return;
    }
    const ok = await this.confirm.ask({
      title: 'Start online checkout?',
      message: `Open Paystack for invoice ${invoice.invoiceNumber} (${this.formatMoney(due, invoice.currency)} outstanding).`,
      confirmLabel: 'Continue to Paystack',
    });
    if (!ok) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.http
      .post<{
        authorizationUrl?: string;
        accessCode?: string;
        reference: string;
        publicKey?: string;
      }>(`${API_BASE}/tenant/payments/fees/checkout`, {
        invoiceId: invoice.id,
        payerEmail: email,
        callbackUrl: `${window.location.origin}/fees?section=collections`,
      })
      .subscribe({
        next: (result) => {
          void this.paystackCheckout
            .open({
              accessCode: result.accessCode,
              authorizationUrl: result.authorizationUrl,
              reference: result.reference,
              publicKey: result.publicKey,
            })
            .then((outcome) => {
              if (outcome.status === 'redirected') {
                this.busy.set(false);
                this.notice.set('Continue payment in Paystack. We will verify when you return.');
                return;
              }
              if (outcome.status === 'success') {
                this.verifyCheckoutReference(outcome.reference);
                return;
              }
              this.busy.set(false);
              if (outcome.status === 'cancelled') {
                this.error.set('Checkout was cancelled');
              } else {
                this.error.set(outcome.message || 'Could not complete online checkout');
              }
            });
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(this.readError(err, 'Could not start online checkout'));
        },
      });
  }

  private verifyCheckoutReference(reference: string, attempt = 0) {
    this.busy.set(true);
    this.http.post(`${API_BASE}/tenant/payments/fees/verify`, { reference }).subscribe({
      next: () => {
        this.busy.set(false);
        this.notice.set('Payment verified successfully.');
        this.reload();
        void this.router.navigate([], {
          queryParams: { reference: null, trxref: null, section: this.section() },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      },
      error: (err: unknown) => {
        const message = this.readError(err, 'Payment completed but verification failed');
        const retryable =
          attempt < 2 &&
          /not successful|pending|processing|ongoing/i.test(message);
        if (retryable) {
          window.setTimeout(() => this.verifyCheckoutReference(reference, attempt + 1), 1500);
          return;
        }
        this.busy.set(false);
        this.error.set(message);
        this.reload();
      },
    });
  }

  reload() {
    const branchId = this.branches.branchId();
    if (!branchId) {
      return;
    }
    const params = { branchId };
    if (this.canViewStructures()) {
      this.http.get<FeePaymentGroup[]>(`${API_BASE}/tenant/fees/groups`, { params }).subscribe({
        next: (rows) => this.groups.set(rows),
        error: (err: unknown) => this.error.set(this.readError(err, 'Could Not Load Payment Groups')),
      });
      this.http.get<FeeStructure[]>(`${API_BASE}/tenant/fees/structures`, { params }).subscribe({
        next: (rows) => this.structures.set(rows),
        error: () => this.structures.set([]),
      });
    }
    if (this.auth.hasPermission('fees.invoices.manage')) {
      this.http.get<SectionOption[]>(`${API_BASE}/tenant/academics/sections`).subscribe({
        next: (rows) => this.sections.set(rows),
        error: () => this.sections.set([]),
      });
      this.http.get<ClassOption[]>(`${API_BASE}/tenant/academics/classes`).subscribe({
        next: (rows) => this.classes.set(rows),
        error: () => this.classes.set([]),
      });
    }
    if (this.canViewInvoices()) {
      this.http.get<FeeInvoice[]>(`${API_BASE}/tenant/fees/invoices`, { params }).subscribe({
        next: (rows) => this.invoices.set(rows),
        error: (err: unknown) => this.error.set(this.readError(err, 'Could Not Load Invoices')),
      });
    }
    if (this.canViewMethods()) {
      this.http.get<PaymentMethod[]>(`${API_BASE}/tenant/fees/methods`, { params }).subscribe({
        next: (rows) => this.methods.set(rows),
        error: () => this.methods.set([]),
      });
    }
    if (this.auth.hasPermission('students.records.view')) {
      this.http
        .get<StudentOption[]>(`${API_BASE}/tenant/students`, { params })
        .subscribe({
          next: (rows) => this.students.set(rows),
          error: () => this.students.set([]),
        });
    }
    if (this.auth.hasPermission('fees.checkout.initiate')) {
      this.http.get<CheckoutConfig>(`${API_BASE}/tenant/payments/config`).subscribe({
        next: (cfg) => this.checkoutConfig.set(cfg),
        error: () => this.checkoutConfig.set({ configured: false }),
      });
    }
    if (this.canViewSettings()) {
      this.reloadSettings();
    }
  }

  private reloadSettings() {
    this.http.get<SettingValue[]>(`${API_BASE}/tenant/settings`).subscribe({
      next: (rows) => {
        const valueFor = (key: string) => rows.find((row) => row.key === key)?.value;
        const currency = valueFor('fees.currency');
        const dueDays = valueFor('fees.invoice_due_days');
        const prefix = valueFor('fees.receipt_prefix');
        const allowPartial = valueFor('fees.allow_partial_payments');
        const online = valueFor('fees.online_checkout_enabled');
        const channelsRaw = valueFor('fees.paystack_channels');
        const channels = Array.isArray(channelsRaw)
          ? channelsRaw.map((value) => String(value))
          : ['card', 'bank', 'ussd', 'bank_transfer', 'qr', 'mobile_money'];
        this.settingsForm.patchValue({
          currency: typeof currency === 'string' ? currency : 'NGN',
          dueDays: typeof dueDays === 'number' ? dueDays : Number(dueDays ?? 14),
          receiptPrefix: typeof prefix === 'string' ? prefix : 'INV',
          allowPartial: allowPartial !== false,
          onlineCheckout: online !== false,
          channelCard: channels.includes('card'),
          channelBank: channels.includes('bank'),
          channelUssd: channels.includes('ussd'),
          channelBankTransfer: channels.includes('bank_transfer'),
          channelQr: channels.includes('qr'),
          channelMobileMoney: channels.includes('mobile_money'),
        });
      },
      error: () => undefined,
    });
  }

  private defaultSection(): FeesSection {
    if (this.canViewInvoices()) {
      return 'collections';
    }
    if (this.canViewStructures()) {
      return 'catalog';
    }
    if (this.canViewMethods()) {
      return 'methods';
    }
    return 'settings';
  }

  private readError(err: unknown, fallback: string) {
    const httpErr = err as { error?: { message?: string }; message?: string };
    return httpErr?.error?.message ?? httpErr?.message ?? fallback;
  }
}
