import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { finalize } from 'rxjs';
import { CustomerApiService } from './customer-api.service';
import { Customer, CustomerInput } from './customer.model';

@Component({
  selector: 'app-customers-page',
  standalone: true,
  imports: [
    DecimalPipe,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSnackBarModule,
  ],
  template: `
    <main class="customers-page">
      <header class="page-header">
        <div>
          <span class="page-kicker">KiranaAI workspace</span>
          <h1>Customers &amp; Khata</h1>
          <p>Manage customer details and review outstanding Udhar.</p>
        </div>
        <button mat-flat-button type="button" class="add-button" (click)="openCustomerForm()">
          <mat-icon>person_add</mat-icon>
          Add customer
        </button>
      </header>

      <section class="metric-grid" aria-label="Customer summary">
        <mat-card class="metric-card">
          <span>Total customers</span>
          <strong>{{ customers().length }}</strong>
          <mat-icon>people</mat-icon>
        </mat-card>
        <mat-card class="metric-card warning-metric">
          <span>Outstanding Udhar</span>
          <strong>₹{{ totalUdhar() | number:'1.2-2' }}</strong>
          <mat-icon>account_balance_wallet</mat-icon>
        </mat-card>
        <mat-card class="metric-card">
          <span>Customers with balance</span>
          <strong>{{ customersWithBalance() }}</strong>
          <mat-icon>receipt_long</mat-icon>
        </mat-card>
      </section>

      @if (showForm()) {
        <mat-card class="customer-form-card">
          <div class="section-heading">
            <div>
              <h2>{{ editingCustomer() ? 'Edit customer' : 'Add a customer' }}</h2>
              <p>Udhar is calculated from this customer's unpaid sales.</p>
            </div>
            <button
              mat-icon-button
              type="button"
              aria-label="Close customer form"
              (click)="closeCustomerForm()"
              [disabled]="isSaving()"
            >
              <mat-icon>close</mat-icon>
            </button>
          </div>

          <form #customerForm="ngForm" class="entry-form" (ngSubmit)="saveCustomer()">
            <mat-form-field appearance="outline">
              <mat-label>Customer name</mat-label>
              <input
                matInput
                name="customerName"
                [(ngModel)]="formName"
                required
                maxlength="160"
                autocomplete="name"
              />
              @if (customerForm.controls['customerName']?.invalid && customerForm.controls['customerName']?.touched) {
                <mat-error>Customer name is required</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Phone number (optional)</mat-label>
              <input
                matInput
                name="customerPhone"
                [(ngModel)]="formPhone"
                maxlength="30"
                type="tel"
                autocomplete="tel"
              />
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Address (optional)</mat-label>
              <input
                matInput
                name="customerAddress"
                [(ngModel)]="formAddress"
                maxlength="255"
                autocomplete="street-address"
              />
            </mat-form-field>

            @if (submitError()) {
              <p class="form-error" role="alert">{{ submitError() }}</p>
            }

            <div class="form-actions">
              <button mat-button type="button" (click)="closeCustomerForm()" [disabled]="isSaving()">
                Cancel
              </button>
              <button
                mat-flat-button
                type="submit"
                [disabled]="customerForm.invalid || isSaving()"
              >
                {{ isSaving() ? 'Saving...' : editingCustomer() ? 'Save changes' : 'Add customer' }}
              </button>
            </div>
          </form>
        </mat-card>
      }

      <mat-card class="customers-card">
        <div class="toolbar">
          <mat-form-field appearance="outline" class="search-field">
            <mat-icon matPrefix>search</mat-icon>
            <mat-label>Search name or phone</mat-label>
            <input
              matInput
              [ngModel]="searchText()"
              (ngModelChange)="searchText.set($event)"
              [ngModelOptions]="{ standalone: true }"
            />
          </mat-form-field>
          <span class="result-count">
            {{ isLoading() ? 'Loading customers...' : filteredCustomers().length + ' customers' }}
          </span>
        </div>

        <div class="table-wrap">
          <table class="customers-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Phone</th>
                <th>Address</th>
                <th>Outstanding Udhar</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              @if (isLoading()) {
                <tr>
                  <td colspan="5" class="empty-state" aria-live="polite">
                    <mat-icon>sync</mat-icon>
                    <strong>Loading customers</strong>
                    <span>Fetching customer records from the backend.</span>
                  </td>
                </tr>
              } @else if (loadError()) {
                <tr>
                  <td colspan="5" class="empty-state" role="alert">
                    <mat-icon>error_outline</mat-icon>
                    <strong>Customers could not be loaded</strong>
                    <span>{{ loadError() }}</span>
                    <button mat-button type="button" (click)="loadCustomers()">Try again</button>
                  </td>
                </tr>
              } @else {
                @for (customer of filteredCustomers(); track customer.id) {
                  <tr>
                    <td><strong>{{ customer.name }}</strong></td>
                    <td>{{ customer.phone || '—' }}</td>
                    <td class="address-cell">{{ customer.address || '—' }}</td>
                    <td>
                      <strong [class.has-balance]="customer.outstandingBalance > 0">
                        ₹{{ customer.outstandingBalance | number:'1.2-2' }}
                      </strong>
                    </td>
                    <td>
                      <div class="actions">
                        <button
                          mat-icon-button
                          type="button"
                          aria-label="Edit customer"
                          (click)="openCustomerForm(customer)"
                        >
                          <mat-icon>edit</mat-icon>
                        </button>
                        <button
                          mat-icon-button
                          type="button"
                          class="delete-action"
                          aria-label="Delete customer"
                          [disabled]="deletingCustomerIds().has(customer.id)"
                          (click)="deleteCustomer(customer)"
                        >
                          <mat-icon>delete</mat-icon>
                        </button>
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="5" class="empty-state">
                      <mat-icon>people</mat-icon>
                      <strong>No customers found</strong>
                      <span>Try another search or add a customer.</span>
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      </mat-card>
    </main>
  `,
  styleUrl: './customers.scss',
})
export class CustomersPage implements OnInit {
  private readonly customerApi = inject(CustomerApiService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly customers = signal<Customer[]>([]);
  protected readonly isLoading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly searchText = signal('');
  protected readonly showForm = signal(false);
  protected readonly editingCustomer = signal<Customer | null>(null);
  protected readonly isSaving = signal(false);
  protected readonly submitError = signal<string | null>(null);
  protected readonly deletingCustomerIds = signal<ReadonlySet<number>>(new Set());
  protected formName = '';
  protected formPhone = '';
  protected formAddress = '';
  protected readonly filteredCustomers = computed(() => {
    const query = this.searchText().trim().toLowerCase();
    return this.customers().filter((customer) =>
      !query ||
      customer.name.toLowerCase().includes(query) ||
      customer.phone?.toLowerCase().includes(query),
    );
  });
  protected readonly totalUdhar = computed(() =>
    this.customers().reduce(
      (total, customer) => total + Math.round(customer.outstandingBalance * 100),
      0,
    ) / 100,
  );
  protected readonly customersWithBalance = computed(() =>
    this.customers().filter((customer) => customer.outstandingBalance > 0).length,
  );

  ngOnInit(): void {
    this.loadCustomers();
  }

  protected loadCustomers(): void {
    this.isLoading.set(true);
    this.loadError.set(null);
    this.customerApi
      .getCustomers()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (customers) => {
          this.customers.set(customers);
          this.isLoading.set(false);
        },
        error: (error: unknown) => {
          console.error('Failed to load customers from the backend.', error);
          this.loadError.set(
            'Check that the backend is running at http://localhost:3000, then try again.',
          );
          this.isLoading.set(false);
        },
      });
  }

  protected openCustomerForm(customer?: Customer): void {
    this.editingCustomer.set(customer ?? null);
    this.formName = customer?.name ?? '';
    this.formPhone = customer?.phone ?? '';
    this.formAddress = customer?.address ?? '';
    this.submitError.set(null);
    this.showForm.set(true);
  }

  protected closeCustomerForm(): void {
    if (this.isSaving()) return;
    this.showForm.set(false);
    this.submitError.set(null);
  }

  protected saveCustomer(): void {
    if (this.isSaving()) return;

    const name = this.formName.trim();
    if (!name) {
      this.submitError.set('Customer name is required.');
      return;
    }

    const customerData: CustomerInput = {
      name,
      phone: this.formPhone.trim() || null,
      address: this.formAddress.trim() || null,
    };
    const editingCustomer = this.editingCustomer();
    const request = editingCustomer
      ? this.customerApi.updateCustomer(editingCustomer.id, customerData)
      : this.customerApi.createCustomer(customerData);

    this.isSaving.set(true);
    this.submitError.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (savedCustomer) => {
        this.isSaving.set(false);
        this.showForm.set(false);
        this.editingCustomer.set(null);
        this.snackBar.open(
          `${savedCustomer.name} was ${editingCustomer ? 'updated' : 'added'} successfully.`,
          'Close',
          { duration: 4000 },
        );
        this.loadCustomers();
      },
      error: (error: unknown) => {
        console.error('Failed to save customer.', error);
        this.isSaving.set(false);
        this.submitError.set(this.getSaveErrorMessage(error, Boolean(editingCustomer)));
      },
    });
  }

  protected deleteCustomer(customer: Customer): void {
    if (this.deletingCustomerIds().has(customer.id)) return;
    const confirmed = window.confirm(
      `Delete ${customer.name}? Past sales will remain but will no longer be linked to this customer. Customers with unpaid Udhar cannot be deleted.`,
    );
    if (!confirmed) return;

    this.deletingCustomerIds.update((ids) => new Set(ids).add(customer.id));
    this.customerApi
      .deleteCustomer(customer.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.deletingCustomerIds.update((ids) => {
            const updatedIds = new Set(ids);
            updatedIds.delete(customer.id);
            return updatedIds;
          });
        }),
      )
      .subscribe({
        next: () => {
          this.snackBar.open(`${customer.name} was deleted.`, 'Close', { duration: 4000 });
          this.loadCustomers();
        },
        error: (error: unknown) => {
          console.error('Failed to delete customer.', error);
          this.snackBar.open(this.getDeleteErrorMessage(error), 'Close', { duration: 5000 });
        },
      });
  }

  private getSaveErrorMessage(error: unknown, isEditing: boolean): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'Could not reach the backend. Check that it is running and try again.';
      }
      if (error.status === 400) {
        return 'Some customer details are invalid. Check the name, phone, and address.';
      }
      if (error.status === 404 && isEditing) {
        return 'This customer no longer exists. Reload the customer list and try again.';
      }
      if (error.status === 409) {
        return 'That phone number is already being used by another customer.';
      }
    }
    return `The customer could not be ${isEditing ? 'updated' : 'saved'}. Please try again.`;
  }

  private getDeleteErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'Could not reach the backend. Check that it is running and try again.';
      }
      if (error.status === 404) {
        return 'This customer could not be found. Reload the customer list and try again.';
      }
      if (error.status === 409) {
        return 'This customer has outstanding Udhar. Settle the balance before deleting the profile.';
      }
    }
    return 'The customer could not be deleted. Please try again.';
  }
}
