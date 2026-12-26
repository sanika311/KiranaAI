import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { forkJoin } from 'rxjs';
import { Customer } from '../customers/customer.model';
import { CustomerApiService } from '../customers/customer-api.service';
import { Product } from '../products/product.model';
import { ProductApiService } from '../products/product-api.service';
import { SaleApiService } from './sale-api.service';
import { Sale, SaleInput } from './sale.model';

interface SaleDraftItem {
  productId: number | null;
  quantity: number | null;
}

@Component({
  selector: 'app-sales-page',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
  ],
  template: `
    <main class="sales-page">
      <header class="page-header">
        <div>
          <span class="page-kicker">KiranaAI workspace</span>
          <h1>Sales</h1>
          <p>Record sales and track payments, stock, and customer Udhar.</p>
        </div>
        <button mat-flat-button type="button" class="add-button" (click)="toggleSaleForm()">
          <mat-icon>{{ showSaleForm() ? 'close' : 'add' }}</mat-icon>
          {{ showSaleForm() ? 'Close form' : 'New sale' }}
        </button>
      </header>

      <section class="metric-grid" aria-label="Sales summary">
        <mat-card class="metric-card">
          <span>Recorded sales</span>
          <strong>{{ sales().length }}</strong>
          <mat-icon>receipt_long</mat-icon>
        </mat-card>
        <mat-card class="metric-card">
          <span>Sales value</span>
          <strong>₹{{ totalSalesValue() | number:'1.2-2' }}</strong>
          <mat-icon>payments</mat-icon>
        </mat-card>
        <mat-card class="metric-card warning-metric">
          <span>Outstanding Udhar</span>
          <strong>₹{{ totalUdhar() | number:'1.2-2' }}</strong>
          <mat-icon>account_balance_wallet</mat-icon>
        </mat-card>
      </section>

      @if (showSaleForm()) {
        <mat-card class="sale-form-card">
          <div class="section-heading">
            <div>
              <h2>Record a sale</h2>
              <p>Prices and totals are checked by the backend; stock changes are recorded atomically.</p>
            </div>
          </div>

          @if (optionsError()) {
            <p class="form-error" role="alert">{{ optionsError() }}</p>
          } @else {
            <div class="sale-header-fields">
              <div class="customer-selection">
                <mat-form-field appearance="outline">
                  <mat-label>Select Customer</mat-label>
                  <mat-select
                    [ngModel]="customerId()"
                    (ngModelChange)="customerId.set($event)"
                    [ngModelOptions]="{ standalone: true }"
                    [disabled]="isSaving() || isLoadingOptions()"
                  >
                    <mat-select-trigger>{{ selectedCustomerName() }}</mat-select-trigger>
                    <mat-option [value]="'walk-in'">Walk-in Customer</mat-option>
                    @for (customer of customers(); track customer.id) {
                      <mat-option [value]="customer.id">{{ customer.name }}</mat-option>
                    }
                  </mat-select>
                </mat-form-field>
                @if (customerId() === 'walk-in') {
                  <p class="walk-in-reminder" role="status">
                    <mat-icon>info</mat-icon>
                    This sale will not be linked to a registered customer or added to a customer's Udhar.
                  </p>
                }
              </div>

              <mat-form-field appearance="outline">
                <mat-label>Amount paid (₹)</mat-label>
                <input
                  matInput
                  type="number"
                  min="0"
                  step="0.01"
                  [ngModel]="amountPaid()"
                  (ngModelChange)="amountPaid.set($event)"
                  [ngModelOptions]="{ standalone: true }"
                  [disabled]="isSaving()"
                />
              </mat-form-field>
            </div>

            <div class="section-heading items-heading">
              <div>
                <h3>Products</h3>
                <p>Only active products are available for sale.</p>
              </div>
              <button mat-stroked-button type="button" (click)="addItem()" [disabled]="isSaving()">
                <mat-icon>add</mat-icon>
                Add item
              </button>
            </div>

            <div class="sale-items">
              @for (item of draftItems(); track $index) {
                <div class="sale-item-row">
                  <mat-form-field appearance="outline">
                    <mat-label>Product</mat-label>
                    <mat-select
                      [ngModel]="item.productId"
                      (ngModelChange)="setItemProduct($index, $event)"
                      [ngModelOptions]="{ standalone: true }"
                      [disabled]="isSaving() || isLoadingOptions()"
                    >
                      @for (product of products(); track product.id) {
                        <mat-option [value]="product.id">
                          {{ product.name }} · {{ product.stockQuantity }} {{ product.unit }} available
                        </mat-option>
                      }
                    </mat-select>
                  </mat-form-field>
                  <mat-form-field appearance="outline">
                    <mat-label>Quantity</mat-label>
                    <input
                      matInput
                      type="number"
                      min="0.001"
                      step="0.001"
                      [ngModel]="item.quantity"
                      (ngModelChange)="setItemQuantity($index, $event)"
                      [ngModelOptions]="{ standalone: true }"
                      [disabled]="isSaving()"
                    />
                  </mat-form-field>
                  <span class="line-price">
                    @if (getDraftProduct(item); as product) {
                      ₹{{ product.sellingPrice | number:'1.2-2' }} / {{ product.unit }}
                    } @else {
                      Select a product
                    }
                  </span>
                  <button
                    mat-icon-button
                    type="button"
                    aria-label="Remove sale item"
                    (click)="removeItem($index)"
                    [disabled]="isSaving() || draftItems().length === 1"
                  >
                    <mat-icon>delete</mat-icon>
                  </button>
                </div>
              }
            </div>

            <div class="sale-total">
              <span>Estimated total <small>(final total is calculated by the backend)</small></span>
              <strong>₹{{ estimatedTotal() | number:'1.2-2' }}</strong>
            </div>
            @if (submitError()) {
              <p class="form-error" role="alert">{{ submitError() }}</p>
            }
            <div class="form-actions">
              <button mat-button type="button" (click)="showSaleForm.set(false)" [disabled]="isSaving()">
                Cancel
              </button>
              <button
                mat-flat-button
                type="button"
                (click)="submitSale()"
                [disabled]="!canSubmitSale()"
              >
                {{ isSaving() ? 'Saving sale...' : 'Complete sale' }}
              </button>
            </div>
          }
        </mat-card>
      }

      <mat-card class="sales-card">
        <div class="toolbar">
          <mat-form-field appearance="outline" class="search-field">
            <mat-icon matPrefix>search</mat-icon>
            <mat-label>Search customer or product</mat-label>
            <input
              matInput
              [ngModel]="searchText()"
              (ngModelChange)="searchText.set($event)"
              [ngModelOptions]="{ standalone: true }"
            />
          </mat-form-field>
          <span class="result-count">
            {{ isLoadingSales() ? 'Loading sales...' : filteredSales().length + ' sales' }}
          </span>
        </div>

        <div class="table-wrap">
          <table class="sales-table">
            <thead>
              <tr>
                <th>Sale</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Total</th>
                <th>Paid</th>
                <th>Udhar</th>
              </tr>
            </thead>
            <tbody>
              @if (isLoadingSales()) {
                <tr>
                  <td colspan="7" class="empty-state" aria-live="polite">
                    <mat-icon>sync</mat-icon>
                    <strong>Loading sales</strong>
                    <span>Fetching recorded sales from the backend.</span>
                  </td>
                </tr>
              } @else if (salesError()) {
                <tr>
                  <td colspan="7" class="empty-state" role="alert">
                    <mat-icon>error_outline</mat-icon>
                    <strong>Sales could not be loaded</strong>
                    <span>{{ salesError() }}</span>
                    <button mat-button type="button" (click)="loadSales()">Try again</button>
                  </td>
                </tr>
              } @else {
                @for (sale of filteredSales(); track sale.id) {
                  <tr>
                    <td><strong>SALE-{{ sale.id.toString().padStart(4, '0') }}</strong></td>
                    <td>{{ sale.saleDate | date:'short' }}</td>
                    <td>{{ sale.customerName }}</td>
                    <td class="items-summary">{{ getItemSummary(sale) }}</td>
                    <td>₹{{ sale.totalAmount | number:'1.2-2' }}</td>
                    <td>₹{{ sale.amountPaid | number:'1.2-2' }}</td>
                    <td>
                      <strong [class.has-balance]="sale.pendingAmount > 0">
                        ₹{{ sale.pendingAmount | number:'1.2-2' }}
                      </strong>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="7" class="empty-state">
                      <mat-icon>point_of_sale</mat-icon>
                      <strong>No sales found</strong>
                      <span>Record a sale to see it here.</span>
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
  styleUrl: './sales.scss',
})
export class SalesPage implements OnInit {
  private readonly saleApi = inject(SaleApiService);
  private readonly productApi = inject(ProductApiService);
  private readonly customerApi = inject(CustomerApiService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly sales = signal<Sale[]>([]);
  protected readonly products = signal<Product[]>([]);
  protected readonly customers = signal<Customer[]>([]);
  protected readonly isLoadingSales = signal(true);
  protected readonly isLoadingOptions = signal(true);
  protected readonly salesError = signal<string | null>(null);
  protected readonly optionsError = signal<string | null>(null);
  protected readonly submitError = signal<string | null>(null);
  protected readonly showSaleForm = signal(false);
  protected readonly isSaving = signal(false);
  protected readonly searchText = signal('');
  protected readonly customerId = signal<number | 'walk-in'>('walk-in');
  protected readonly amountPaid = signal<number | null>(0);
  protected readonly draftItems = signal<SaleDraftItem[]>([{ productId: null, quantity: null }]);
  protected readonly selectedCustomerName = computed(() => {
    const selectedId = this.customerId();
    if (selectedId === 'walk-in') return 'Walk-in Customer';
    return this.customers().find((customer) => customer.id === selectedId)?.name ?? 'Select Customer';
  });

  protected readonly filteredSales = computed(() => {
    const query = this.searchText().trim().toLowerCase();
    return this.sales().filter((sale) =>
      !query ||
      sale.customerName.toLowerCase().includes(query) ||
      sale.items.some((item) => item.productName.toLowerCase().includes(query)),
    );
  });
  protected readonly totalSalesValue = computed(() =>
    this.sales().reduce(
      (total, sale) => total + Math.round(sale.totalAmount * 100),
      0,
    ) / 100,
  );
  protected readonly totalUdhar = computed(() =>
    this.sales().reduce(
      (total, sale) => total + Math.round(sale.pendingAmount * 100),
      0,
    ) / 100,
  );
  protected readonly estimatedTotal = computed(() =>
    this.draftItems().reduce((total, item) => {
      const product = item.productId === null
        ? undefined
        : this.products().find((candidate) => candidate.id === item.productId);
      if (!product || !item.quantity || item.quantity <= 0) return total;
      const unitPriceCents = Math.round(product.sellingPrice * 100);
      const quantityMilli = Math.round(item.quantity * 1000);
      return total + Math.round((unitPriceCents * quantityMilli) / 1000);
    }, 0) / 100,
  );

  ngOnInit(): void {
    this.loadSales();
    this.loadOptions();
  }

  protected loadSales(): void {
    this.isLoadingSales.set(true);
    this.salesError.set(null);
    this.saleApi
      .getSales()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (sales) => {
          this.sales.set(sales);
          this.isLoadingSales.set(false);
        },
        error: (error: unknown) => {
          console.error('Failed to load sales from the backend.', error);
          this.salesError.set('Check that the backend is running at http://localhost:3000, then try again.');
          this.isLoadingSales.set(false);
        },
      });
  }

  protected toggleSaleForm(): void {
    this.showSaleForm.update((showing) => !showing);
    this.submitError.set(null);
  }

  protected loadOptions(): void {
    this.isLoadingOptions.set(true);
    this.optionsError.set(null);
    forkJoin({
      products: this.productApi.getProducts(),
      customers: this.customerApi.getCustomers(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ products, customers }) => {
          this.products.set(products);
          this.customers.set(customers);
          this.isLoadingOptions.set(false);
        },
        error: (error: unknown) => {
          console.error('Failed to load sale form options.', error);
          this.optionsError.set('Products or customers could not be loaded. Refresh and try again.');
          this.isLoadingOptions.set(false);
        },
      });
  }

  protected addItem(): void {
    this.draftItems.update((items) => [...items, { productId: null, quantity: null }]);
  }

  protected removeItem(index: number): void {
    if (this.draftItems().length <= 1) return;
    this.draftItems.update((items) => items.filter((_, itemIndex) => itemIndex !== index));
  }

  protected setItemProduct(index: number, productId: number | null): void {
    this.draftItems.update((items) =>
      items.map((item, itemIndex) => itemIndex === index ? { ...item, productId } : item),
    );
  }

  protected setItemQuantity(index: number, quantity: number | null): void {
    this.draftItems.update((items) =>
      items.map((item, itemIndex) => itemIndex === index ? { ...item, quantity } : item),
    );
  }

  protected getDraftProduct(item: SaleDraftItem): Product | undefined {
    return item.productId === null
      ? undefined
      : this.products().find((product) => product.id === item.productId);
  }

  protected canSubmitSale(): boolean {
    if (this.isSaving() || this.isLoadingOptions() || this.optionsError()) return false;
    const requestedQuantities = new Map<number, number>();
    for (const item of this.draftItems()) {
      if (
        item.productId === null ||
        item.quantity === null ||
        !Number.isFinite(item.quantity) ||
        item.quantity <= 0
      ) {
        return false;
      }
      requestedQuantities.set(
        item.productId,
        (requestedQuantities.get(item.productId) ?? 0) + item.quantity,
      );
    }

    for (const [productId, quantity] of requestedQuantities) {
      const product = this.products().find((candidate) => candidate.id === productId);
      if (!product || !product.isActive || quantity > product.stockQuantity) return false;
    }

    const paid = this.amountPaid();
    return paid !== null &&
      Number.isFinite(paid) &&
      paid >= 0 &&
      paid <= this.estimatedTotal();
  }

  protected submitSale(): void {
    if (!this.canSubmitSale()) return;
    const items: SaleInput['items'] = [];
    for (const item of this.draftItems()) {
      if (item.productId === null || item.quantity === null) return;
      items.push({ productId: item.productId, quantity: item.quantity });
    }

    const saleData: SaleInput = {
      customerId: this.toCustomerId(),
      amountPaid: this.amountPaid() ?? 0,
      items,
    };

    this.isSaving.set(true);
    this.submitError.set(null);
    this.saleApi
      .createSale(saleData)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (sale) => {
          this.isSaving.set(false);
          this.showSaleForm.set(false);
          this.resetSaleForm();
          this.snackBar.open(`Sale SALE-${sale.id.toString().padStart(4, '0')} was recorded.`, 'Close', {
            duration: 4000,
          });
          this.loadSales();
          this.loadOptions();
        },
        error: (error: unknown) => {
          console.error('Failed to record sale.', error);
          this.isSaving.set(false);
          this.submitError.set(this.getSaleErrorMessage(error));
        },
      });
  }

  protected getItemSummary(sale: Sale): string {
    return sale.items.map((item) => `${item.productName} × ${item.quantity}`).join(', ');
  }

  private resetSaleForm(): void {
    this.customerId.set('walk-in');
    this.amountPaid.set(0);
    this.draftItems.set([{ productId: null, quantity: null }]);
    this.submitError.set(null);
  }

  private toCustomerId(): number | null {
    const selectedId = this.customerId();
    return selectedId === 'walk-in' ? null : selectedId;
  }

  private getSaleErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'Could not reach the backend. Check that it is running and try again.';
      }
      if (error.status === 400) {
        return 'Sale details are invalid. Check quantities and amount paid.';
      }
      if (error.status === 404) {
        return 'A selected product or customer no longer exists. Refresh and try again.';
      }
      if (error.status === 409) {
        return 'Stock changed or is insufficient. Refresh product availability and try again.';
      }
    }
    return 'The sale could not be recorded. Please try again.';
  }
}
