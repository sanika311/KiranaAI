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
import { Product } from '../products/product.model';
import { ProductApiService } from '../products/product-api.service';
import { Supplier } from '../suppliers/supplier.model';
import { SupplierApiService } from '../suppliers/supplier-api.service';
import { PurchaseApiService } from './purchase-api.service';
import { Purchase, PurchaseInput } from './purchase.model';

interface PurchaseDraftItem {
  productId: number | null;
  quantity: number | null;
  unitCost: number | null;
}

interface PendingPurchaseAttempt {
  idempotencyKey: string;
  purchase: PurchaseInput;
}

const DUPLICATE_PRODUCT_ERROR = 'Each product can only be added once per purchase.';
const MAX_PURCHASE_ITEMS = 100;
const PENDING_PURCHASE_STORAGE_KEY = 'kiranaai.pending-purchase';

@Component({
  selector: 'app-purchases-page',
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
    <main class="purchases-page">
      <header class="page-header">
        <div>
          <span class="page-kicker">KiranaAI workspace</span>
          <h1>Purchases</h1>
          <p>Record supplier purchases and review stock purchases and payments.</p>
        </div>
        <button
          mat-flat-button
          type="button"
          class="add-button"
          (click)="togglePurchaseForm()"
          [disabled]="isPurchaseLocked()"
        >
          <mat-icon>{{ showPurchaseForm() ? 'close' : 'add' }}</mat-icon>
          {{ showPurchaseForm() ? 'Close form' : 'Record purchase' }}
        </button>
      </header>

      <section class="metric-grid" aria-label="Purchase summary">
        <mat-card class="metric-card">
          <span>Purchase entries</span>
          <strong>{{ isLoadingPurchases() ? '…' : purchasesError() ? '—' : purchases().length }}</strong>
          <mat-icon>receipt_long</mat-icon>
        </mat-card>
        <mat-card class="metric-card">
          <span>Total purchase value</span>
          <strong>
            {{ isLoadingPurchases() ? '…' : purchasesError() ? '—' : ('₹' + (totalPurchaseValue() | number:'1.2-2')) }}
          </strong>
          <mat-icon>shopping_cart</mat-icon>
        </mat-card>
        <mat-card class="metric-card warning-metric">
          <span>Pending payments</span>
          <strong>
            {{ isLoadingPurchases() ? '…' : purchasesError() ? '—' : ('₹' + (totalPendingAmount() | number:'1.2-2')) }}
          </strong>
          <mat-icon>account_balance_wallet</mat-icon>
        </mat-card>
      </section>

      @if (purchasesError()) {
        <div class="summary-error" role="alert">
          <mat-icon>error_outline</mat-icon>
          <span>Purchase summary is unavailable. {{ purchasesError() }}</span>
          <button mat-button type="button" (click)="loadPurchases()">Retry</button>
        </div>
      }

      @if (showPurchaseForm()) {
        <mat-card class="purchase-form-card">
          <div class="section-heading">
            <div>
              <h2>Record a purchase</h2>
              <p>Stock and purchase history are updated by the backend after saving.</p>
            </div>
          </div>

          @if (pendingPurchaseAttempt()) {
            <div class="pending-purchase-notice" role="status">
              <mat-icon>sync</mat-icon>
              <span>The previous save may have completed. Retry the same request safely; it will not create a duplicate.</span>
              <button mat-stroked-button type="button" (click)="retryPendingPurchase()" [disabled]="isSaving()">
                {{ isSaving() ? 'Checking purchase…' : 'Retry pending purchase' }}
              </button>
            </div>
          }

          @if (pendingAttemptRecoveryError()) {
            <div class="form-error recovery-error" role="alert">
              <span>{{ pendingAttemptRecoveryError() }}</span>
              <button mat-button type="button" (click)="clearUnrestorableAttempt()">
                I checked purchase history; continue
              </button>
            </div>
          }

          @if (optionsError()) {
            <p class="form-error" role="alert">{{ optionsError() }}</p>
            <button mat-button type="button" (click)="loadOptions()">Try loading suppliers and products again</button>
          } @else if (isLoadingOptions()) {
            <p class="loading-message" role="status">Loading suppliers and products…</p>
          } @else {
            <form (ngSubmit)="savePurchase()">
              <div class="purchase-header-fields">
                <mat-form-field appearance="outline">
                  <mat-label>Supplier</mat-label>
                  <mat-select
                    [ngModel]="supplierId()"
                    (ngModelChange)="supplierId.set($event)"
                    [ngModelOptions]="{ standalone: true }"
                    [disabled]="isPurchaseLocked()"
                    required
                  >
                    <mat-option [value]="null">Select supplier</mat-option>
                    @for (supplier of suppliers(); track supplier.id) {
                      <mat-option [value]="supplier.id">{{ supplier.name }}</mat-option>
                    }
                  </mat-select>
                  @if (suppliers().length === 0) {
                    <mat-hint>No suppliers found. Add a supplier before recording a purchase.</mat-hint>
                  }
                </mat-form-field>

                <mat-form-field appearance="outline">
                  <mat-label>Purchase date</mat-label>
                  <input
                    matInput
                    type="date"
                    [ngModel]="purchaseDate()"
                    (ngModelChange)="purchaseDate.set($event)"
                    [ngModelOptions]="{ standalone: true }"
                    [disabled]="isPurchaseLocked()"
                    required
                  />
                </mat-form-field>

                <mat-form-field appearance="outline">
                  <mat-label>Amount paid (₹)</mat-label>
                  <input
                    matInput
                    type="number"
                    min="0"
                    step="0.01"
                    [max]="totalAmount()"
                    [ngModel]="amountPaid()"
                    (ngModelChange)="amountPaid.set($event)"
                    [ngModelOptions]="{ standalone: true }"
                    [disabled]="isPurchaseLocked()"
                    required
                  />
                  @if (amountPaid() !== null && amountPaid()! > totalAmount()) {
                    <mat-error>Amount paid cannot exceed the purchase total.</mat-error>
                  }
                </mat-form-field>
              </div>

              <div class="section-heading items-heading">
                <div>
                  <h3>Purchased products</h3>
                  <p>Unit cost and quantity determine each line total.</p>
                </div>
                <button
                  mat-stroked-button
                  type="button"
                  (click)="addItem()"
                  [disabled]="isPurchaseLocked() || draftItems().length >= maxPurchaseItems"
                >
                  <mat-icon>add</mat-icon>
                  Add product
                </button>
              </div>
              <p class="items-limit-hint">
                {{ draftItems().length }} / {{ maxPurchaseItems }} product rows. Each product can be selected once.
              </p>

              <div class="purchase-items">
                @for (item of draftItems(); track $index) {
                  <div class="purchase-item-row">
                    <mat-form-field appearance="outline">
                      <mat-label>Product</mat-label>
                      <mat-select
                        [ngModel]="item.productId"
                        (ngModelChange)="setItemProduct($index, $event)"
                        [ngModelOptions]="{ standalone: true }"
                        [disabled]="isPurchaseLocked()"
                        required
                      >
                        <mat-option [value]="null">Select product</mat-option>
                        @for (product of products(); track product.id) {
                          <mat-option
                            [value]="product.id"
                            [disabled]="isProductSelectedByAnotherRow(product.id, $index)"
                          >
                            {{ product.name }} · {{ product.sku }}
                          </mat-option>
                        }
                      </mat-select>
                      <mat-hint>Each product may only be selected once.</mat-hint>
                    </mat-form-field>

                    <mat-form-field appearance="outline">
                      <mat-label>Quantity</mat-label>
                      <input
                        matInput
                        type="number"
                        min="0.001"
                        max="9999999.999"
                        step="0.001"
                        [ngModel]="item.quantity"
                        (ngModelChange)="setItemQuantity($index, $event)"
                        [ngModelOptions]="{ standalone: true }"
                        [disabled]="isPurchaseLocked()"
                        required
                      />
                    </mat-form-field>

                    <mat-form-field appearance="outline">
                      <mat-label>Unit cost (₹)</mat-label>
                      <input
                        matInput
                        type="number"
                        min="0"
                        max="99999999.99"
                        step="0.01"
                        [ngModel]="item.unitCost"
                        (ngModelChange)="setItemUnitCost($index, $event)"
                        [ngModelOptions]="{ standalone: true }"
                        [disabled]="isPurchaseLocked()"
                        required
                      />
                    </mat-form-field>

                    <div class="line-total">
                      <span>Line total</span>
                      <strong>₹{{ getLineTotal(item) | number:'1.2-2' }}</strong>
                    </div>
                    <button
                      mat-icon-button
                      type="button"
                      class="remove-item"
                      aria-label="Remove product row"
                      (click)="removeItem($index)"
                      [disabled]="isPurchaseLocked()"
                    >
                      <mat-icon>delete</mat-icon>
                    </button>
                  </div>
                } @empty {
                  <p class="empty-items">No product rows. Use “Add product” to add an item.</p>
                }
              </div>

              <div class="purchase-totals">
                <div><span>Total amount</span><strong>₹{{ totalAmount() | number:'1.2-2' }}</strong></div>
                <div><span>Pending amount</span><strong [class.has-balance]="pendingAmount() > 0">₹{{ pendingAmount() | number:'1.2-2' }}</strong></div>
              </div>

              @if (submitError()) {
                <p class="form-error" role="alert">{{ submitError() }}</p>
              }

              <div class="form-actions">
                <button mat-button type="button" (click)="togglePurchaseForm()" [disabled]="isPurchaseLocked()">Cancel</button>
                <button
                  mat-flat-button
                  type="submit"
                  [disabled]="isSaving() || pendingPurchaseAttempt() !== null || suppliers().length === 0 || products().length === 0"
                >
                  {{ isSaving() ? 'Saving purchase…' : 'Save purchase' }}
                </button>
              </div>
            </form>
          }
        </mat-card>
      }

      @if (selectedPurchase() || detailsLoading() || detailsError()) {
        <mat-card class="purchase-details-card">
          <div class="section-heading">
            <div>
              <h2>Purchase details</h2>
              @if (selectedPurchase()) {
                <p>Purchase PUR-{{ selectedPurchase()!.id.toString().padStart(4, '0') }}</p>
              }
            </div>
            <button mat-icon-button type="button" aria-label="Close purchase details" (click)="closeDetails()">
              <mat-icon>close</mat-icon>
            </button>
          </div>
          @if (detailsLoading()) {
            <p class="loading-message" role="status">Loading purchase details…</p>
          } @else if (detailsError()) {
            <p class="form-error" role="alert">{{ detailsError() }}</p>
          } @else if (selectedPurchase(); as purchase) {
            <div class="detail-summary">
              <div><span>Supplier</span><strong>{{ purchase.supplier.name }}</strong></div>
              <div><span>Date</span><strong>{{ purchase.purchaseDate | date:'mediumDate' }}</strong></div>
              <div><span>Total</span><strong>₹{{ purchase.totalAmount | number:'1.2-2' }}</strong></div>
              <div><span>Paid</span><strong>₹{{ purchase.amountPaid | number:'1.2-2' }}</strong></div>
              <div><span>Pending</span><strong [class.has-balance]="purchase.pendingAmount > 0">₹{{ purchase.pendingAmount | number:'1.2-2' }}</strong></div>
            </div>
            <div class="table-wrap">
              <table class="purchase-table detail-table">
                <thead><tr><th>Product</th><th>SKU</th><th>Quantity</th><th>Unit cost</th><th>Line total</th></tr></thead>
                <tbody>
                  @for (item of purchase.items; track item.id) {
                    <tr>
                      <td><strong>{{ item.productName }}</strong></td>
                      <td>{{ item.sku }}</td>
                      <td>{{ item.quantity }}</td>
                      <td>₹{{ item.unitCost | number:'1.2-2' }}</td>
                      <td>₹{{ item.lineTotal | number:'1.2-2' }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </mat-card>
      }

      <mat-card class="purchases-card">
        <div class="toolbar">
          <div>
            <h2>Purchase history</h2>
            <p>Purchases saved to the backend.</p>
          </div>
          <span class="result-count">
            {{ isLoadingPurchases() ? 'Loading purchases…' : purchases().length + ' purchases' }}
          </span>
        </div>

        <div class="table-wrap">
          <table class="purchase-table">
            <thead>
              <tr>
                <th>Purchase</th>
                <th>Supplier</th>
                <th>Date</th>
                <th>Items</th>
                <th>Total amount</th>
                <th>Amount paid</th>
                <th>Pending amount</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              @if (isLoadingPurchases()) {
                <tr>
                  <td colspan="8" class="empty-state" aria-live="polite">
                    <mat-icon>sync</mat-icon>
                    <strong>Loading purchases</strong>
                    <span>Fetching purchase records from the backend.</span>
                  </td>
                </tr>
              } @else if (purchasesError()) {
                <tr>
                  <td colspan="8" class="empty-state" role="alert">
                    <mat-icon>error_outline</mat-icon>
                    <strong>Purchases could not be loaded</strong>
                    <span>{{ purchasesError() }}</span>
                    <button mat-button type="button" (click)="loadPurchases()">Try again</button>
                  </td>
                </tr>
              } @else {
                @for (purchase of purchases(); track purchase.id) {
                  <tr>
                    <td><strong>PUR-{{ purchase.id.toString().padStart(4, '0') }}</strong></td>
                    <td>{{ purchase.supplier.name }}</td>
                    <td>{{ purchase.purchaseDate | date:'mediumDate' }}</td>
                    <td>{{ getItemSummary(purchase) }}</td>
                    <td>₹{{ purchase.totalAmount | number:'1.2-2' }}</td>
                    <td>₹{{ purchase.amountPaid | number:'1.2-2' }}</td>
                    <td><strong [class.has-balance]="purchase.pendingAmount > 0">₹{{ purchase.pendingAmount | number:'1.2-2' }}</strong></td>
                    <td>
                      <button
                        mat-stroked-button
                        type="button"
                        (click)="toggleDetails(purchase)"
                        [disabled]="detailsLoading()"
                      >
                        <mat-icon>visibility</mat-icon>
                        {{ selectedPurchase()?.id === purchase.id ? 'Viewing' : 'View' }}
                      </button>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="8" class="empty-state">
                      <mat-icon>shopping_cart</mat-icon>
                      <strong>No purchases yet</strong>
                      <span>Record a purchase to see it in this list.</span>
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
  styleUrl: './purchases.scss',
})
export class PurchasesPage implements OnInit {
  private readonly purchaseApi = inject(PurchaseApiService);
  private readonly supplierApi = inject(SupplierApiService);
  private readonly productApi = inject(ProductApiService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly purchases = signal<Purchase[]>([]);
  protected readonly suppliers = signal<Supplier[]>([]);
  protected readonly products = signal<Product[]>([]);
  protected readonly draftItems = signal<PurchaseDraftItem[]>([
    { productId: null, quantity: null, unitCost: null },
  ]);
  protected readonly supplierId = signal<number | null>(null);
  protected readonly purchaseDate = signal('');
  protected readonly amountPaid = signal<number | null>(0);
  protected readonly showPurchaseForm = signal(false);
  protected readonly isLoadingOptions = signal(false);
  protected readonly optionsError = signal<string | null>(null);
  protected readonly isLoadingPurchases = signal(true);
  protected readonly purchasesError = signal<string | null>(null);
  protected readonly isSaving = signal(false);
  protected readonly submitError = signal<string | null>(null);
  protected readonly pendingPurchaseAttempt = signal<PendingPurchaseAttempt | null>(null);
  protected readonly pendingAttemptRecoveryError = signal<string | null>(null);
  protected readonly selectedPurchase = signal<Purchase | null>(null);
  protected readonly detailsLoading = signal(false);
  protected readonly detailsError = signal<string | null>(null);
  protected readonly maxPurchaseItems = MAX_PURCHASE_ITEMS;

  protected readonly totalAmount = computed(() =>
    this.roundMoney(this.draftItems().reduce((total, item) => total + this.getLineTotal(item), 0)),
  );
  protected readonly pendingAmount = computed(() =>
    this.roundMoney(this.totalAmount() - (this.amountPaid() ?? 0)),
  );
  protected readonly totalPurchaseValue = computed(() =>
    this.roundMoney(this.purchases().reduce((total, purchase) => total + purchase.totalAmount, 0)),
  );
  protected readonly totalPendingAmount = computed(() =>
    this.roundMoney(this.purchases().reduce((total, purchase) => total + purchase.pendingAmount, 0)),
  );

  ngOnInit(): void {
    this.purchaseDate.set(this.toLocalDateValue(new Date()));
    this.restorePendingPurchaseAttempt();
    this.loadOptions();
    this.loadPurchases();
  }

  protected togglePurchaseForm(): void {
    if (this.isPurchaseLocked()) return;
    this.showPurchaseForm.update((showing) => !showing);
    this.submitError.set(null);
  }

  protected isPurchaseLocked(): boolean {
    return this.isSaving() || this.pendingPurchaseAttempt() !== null;
  }

  protected loadOptions(): void {
    this.isLoadingOptions.set(true);
    this.optionsError.set(null);
    forkJoin({
      suppliers: this.supplierApi.getSuppliers(),
      products: this.productApi.getProducts(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ suppliers, products }) => {
          this.suppliers.set(suppliers);
          this.products.set(products);
          this.isLoadingOptions.set(false);
        },
        error: (error: unknown) => {
          console.error('Failed to load purchase suppliers or products.', error);
          this.optionsError.set(
            'Suppliers or products could not be loaded. Check the backend connection and try again.',
          );
          this.isLoadingOptions.set(false);
        },
      });
  }

  protected loadPurchases(): void {
    this.isLoadingPurchases.set(true);
    this.purchasesError.set(null);
    this.purchaseApi
      .getPurchases()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (purchases) => {
          this.purchases.set(purchases);
          this.isLoadingPurchases.set(false);
        },
        error: (error: unknown) => {
          console.error('Failed to load purchases from the backend.', error);
          this.purchasesError.set(
            'Check that the backend is running at http://localhost:3000, then try again.',
          );
          this.isLoadingPurchases.set(false);
        },
      });
  }

  protected addItem(): void {
    if (this.isPurchaseLocked()) return;
    if (this.draftItems().length >= MAX_PURCHASE_ITEMS) {
      this.submitError.set(`A purchase can contain at most ${MAX_PURCHASE_ITEMS} product rows.`);
      return;
    }
    this.draftItems.update((items) => [...items, { productId: null, quantity: null, unitCost: null }]);
  }

  protected removeItem(index: number): void {
    if (this.isPurchaseLocked()) return;
    this.draftItems.update((items) => items.filter((_item, itemIndex) => itemIndex !== index));
  }

  protected setItemProduct(index: number, productId: number | null): void {
    if (this.isPurchaseLocked()) return;
    if (productId !== null && this.isProductSelectedByAnotherRow(productId, index)) {
      this.submitError.set(DUPLICATE_PRODUCT_ERROR);
      return;
    }

    this.submitError.set(null);
    const product = this.products().find((candidate) => candidate.id === productId);
    this.updateDraftItem(index, {
      productId,
      unitCost: product?.costPrice ?? null,
    });
  }

  protected isProductSelectedByAnotherRow(productId: number, rowIndex: number): boolean {
    return this.draftItems().some(
      (item, index) => index !== rowIndex && item.productId === productId,
    );
  }

  protected setItemQuantity(index: number, quantity: number | null): void {
    if (this.isPurchaseLocked()) return;
    this.updateDraftItem(index, { quantity });
  }

  protected setItemUnitCost(index: number, unitCost: number | null): void {
    if (this.isPurchaseLocked()) return;
    this.updateDraftItem(index, { unitCost });
  }

  protected getLineTotal(item: PurchaseDraftItem): number {
    if (
      item.quantity === null ||
      item.unitCost === null ||
      !Number.isFinite(item.quantity) ||
      !Number.isFinite(item.unitCost)
    ) {
      return 0;
    }
    return this.roundMoney(item.quantity * item.unitCost);
  }

  protected getItemSummary(purchase: Purchase): string {
    return purchase.items.map((item) => `${item.productName} × ${item.quantity}`).join(', ');
  }

  protected toggleDetails(purchase: Purchase): void {
    if (this.selectedPurchase()?.id === purchase.id) {
      this.closeDetails();
      return;
    }

    this.selectedPurchase.set(null);
    this.detailsError.set(null);
    this.detailsLoading.set(true);
    this.purchaseApi
      .getPurchase(purchase.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (details) => {
          this.selectedPurchase.set(details);
          this.detailsLoading.set(false);
        },
        error: (error: unknown) => {
          console.error(`Failed to load purchase ${purchase.id}.`, error);
          this.detailsError.set(this.getPurchaseErrorMessage(error, 'details'));
          this.detailsLoading.set(false);
        },
      });
  }

  protected closeDetails(): void {
    this.selectedPurchase.set(null);
    this.detailsError.set(null);
    this.detailsLoading.set(false);
  }

  protected savePurchase(): void {
    if (this.isSaving()) return;
    const pendingAttempt = this.pendingPurchaseAttempt();
    if (pendingAttempt) {
      this.submitPurchaseAttempt(pendingAttempt);
      return;
    }
    if (this.pendingAttemptRecoveryError()) {
      this.submitError.set(this.pendingAttemptRecoveryError());
      return;
    }

    const validationError = this.getValidationError();
    if (validationError) {
      this.submitError.set(validationError);
      return;
    }

    const items: PurchaseInput['items'] = [];
    for (const item of this.draftItems()) {
      if (item.productId === null || item.quantity === null || item.unitCost === null) return;
      items.push({
        productId: item.productId,
        quantity: item.quantity,
        unitCost: item.unitCost,
      });
    }
    const supplierId = this.supplierId();
    const amountPaid = this.amountPaid();
    if (supplierId === null || amountPaid === null) return;

    const purchaseData: PurchaseInput = {
      supplierId,
      purchaseDate: this.purchaseDate(),
      amountPaid,
      items,
    };

    if (!globalThis.crypto?.randomUUID) {
      this.submitError.set('A secure purchase request ID could not be generated. Refresh and try again.');
      return;
    }

    const attempt: PendingPurchaseAttempt = {
      idempotencyKey: globalThis.crypto.randomUUID(),
      purchase: purchaseData,
    };
    if (!this.persistPendingPurchaseAttempt(attempt)) return;
    this.submitPurchaseAttempt(attempt);
  }

  protected retryPendingPurchase(): void {
    const attempt = this.pendingPurchaseAttempt();
    if (!attempt || this.isSaving()) return;
    this.submitPurchaseAttempt(attempt);
  }

  protected clearUnrestorableAttempt(): void {
    try {
      window.sessionStorage.removeItem(PENDING_PURCHASE_STORAGE_KEY);
      this.pendingAttemptRecoveryError.set(null);
    } catch (error) {
      console.error('Failed to clear an unrestorable pending purchase attempt.', error);
      this.pendingAttemptRecoveryError.set(
        'The saved request could not be cleared. Check browser storage permissions and try again.',
      );
    }
  }

  private submitPurchaseAttempt(attempt: PendingPurchaseAttempt): void {
    this.isSaving.set(true);
    this.submitError.set(null);
    this.purchaseApi
      .createPurchase(attempt.purchase, attempt.idempotencyKey)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (purchase) => {
          this.isSaving.set(false);
          const cleared = this.clearPendingPurchaseAttempt();
          if (cleared) {
            this.showPurchaseForm.set(false);
            this.resetPurchaseForm();
          } else {
            this.submitError.set(
              'The purchase was saved, but its retry marker could not be cleared. Retry the saved request before starting another purchase.',
            );
          }
          this.snackBar.open(
            `Purchase PUR-${purchase.id.toString().padStart(4, '0')} was saved successfully.`,
            'Close',
            { duration: 4000 },
          );
          this.loadPurchases();
          this.loadOptions();
        },
        error: (error: unknown) => {
          console.error('Failed to save purchase.', error);
          this.isSaving.set(false);
          if (this.isDefinitivePurchaseRejection(error)) {
            this.clearPendingPurchaseAttempt();
          }
          this.submitError.set(this.getPurchaseErrorMessage(error, 'save'));
        },
      });
  }

  private persistPendingPurchaseAttempt(attempt: PendingPurchaseAttempt): boolean {
    try {
      window.sessionStorage.setItem(PENDING_PURCHASE_STORAGE_KEY, JSON.stringify(attempt));
      this.pendingPurchaseAttempt.set(attempt);
      return true;
    } catch (error) {
      console.error('Failed to persist the pending purchase attempt.', error);
      this.submitError.set(
        'The purchase request could not be saved for safe retry. Check browser storage permissions and try again.',
      );
      return false;
    }
  }

  private restorePendingPurchaseAttempt(): void {
    try {
      const savedAttempt = window.sessionStorage.getItem(PENDING_PURCHASE_STORAGE_KEY);
      if (savedAttempt === null) return;

      const parsedAttempt: unknown = JSON.parse(savedAttempt);
      if (!this.isPendingPurchaseAttempt(parsedAttempt)) {
        throw new Error('Stored purchase attempt has an invalid shape.');
      }

      this.pendingPurchaseAttempt.set(parsedAttempt);
      this.showPurchaseForm.set(true);
      this.supplierId.set(parsedAttempt.purchase.supplierId);
      this.purchaseDate.set(parsedAttempt.purchase.purchaseDate);
      this.amountPaid.set(parsedAttempt.purchase.amountPaid);
      this.draftItems.set(
        parsedAttempt.purchase.items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          unitCost: item.unitCost,
        })),
      );
    } catch (error) {
      console.error('Failed to restore the pending purchase attempt.', error);
      this.pendingAttemptRecoveryError.set(
        'A saved purchase retry could not be restored. Check purchase history before starting another purchase.',
      );
      this.showPurchaseForm.set(true);
    }
  }

  private isPendingPurchaseAttempt(value: unknown): value is PendingPurchaseAttempt {
    if (typeof value !== 'object' || value === null) return false;
    const attempt = value as Record<string, unknown>;
    if (
      typeof attempt['idempotencyKey'] !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        attempt['idempotencyKey'],
      )
    ) {
      return false;
    }

    const purchase = attempt['purchase'];
    if (typeof purchase !== 'object' || purchase === null) return false;
    const request = purchase as Record<string, unknown>;
    const items = request['items'];
    return (
      Number.isInteger(request['supplierId']) &&
      typeof request['purchaseDate'] === 'string' &&
      Number.isFinite(request['amountPaid']) &&
      (request['amountPaid'] as number) >= 0 &&
      Array.isArray(items) &&
      items.length > 0 &&
      items.length <= MAX_PURCHASE_ITEMS &&
      items.every((item: unknown) => {
        if (typeof item !== 'object' || item === null) return false;
        const purchaseItem = item as Record<string, unknown>;
        return (
          Number.isInteger(purchaseItem['productId']) &&
          Number.isFinite(purchaseItem['quantity']) &&
          (purchaseItem['quantity'] as number) > 0 &&
          Number.isFinite(purchaseItem['unitCost']) &&
          (purchaseItem['unitCost'] as number) >= 0
        );
      })
    );
  }

  private clearPendingPurchaseAttempt(): boolean {
    try {
      window.sessionStorage.removeItem(PENDING_PURCHASE_STORAGE_KEY);
      this.pendingPurchaseAttempt.set(null);
      return true;
    } catch (error) {
      console.error('Failed to clear the pending purchase attempt.', error);
      this.pendingAttemptRecoveryError.set(
        'The saved purchase retry marker could not be cleared. Do not start another purchase until it is resolved.',
      );
      return false;
    }
  }

  private isDefinitivePurchaseRejection(error: unknown): boolean {
    return error instanceof HttpErrorResponse && [400, 404].includes(error.status);
  }

  private updateDraftItem(index: number, changes: Partial<PurchaseDraftItem>): void {
    this.draftItems.update((items) =>
      items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...changes } : item,
      ),
    );
  }

  private getValidationError(): string | null {
    if (this.supplierId() === null) return 'Select a supplier before saving.';
    if (!this.purchaseDate()) return 'Enter the purchase date.';
    if (this.draftItems().length === 0) return 'Add at least one product.';

    const selectedProductIds = this.draftItems()
      .map((item) => item.productId)
      .filter((productId): productId is number => productId !== null);
    if (new Set(selectedProductIds).size !== selectedProductIds.length) {
      return DUPLICATE_PRODUCT_ERROR;
    }

    for (const [index, item] of this.draftItems().entries()) {
      const row = index + 1;
      if (item.productId === null) return `Select a product for row ${row}.`;
      if (
        item.quantity === null ||
        !Number.isFinite(item.quantity) ||
        item.quantity < 0.001 ||
        item.quantity > 9999999.999
      ) {
        return `Enter a valid positive quantity for row ${row}.`;
      }
      if (
        item.unitCost === null ||
        !Number.isFinite(item.unitCost) ||
        item.unitCost < 0 ||
        item.unitCost > 99999999.99
      ) {
        return `Enter a valid non-negative unit cost for row ${row}.`;
      }
    }

    const totalAmount = this.totalAmount();
    if (totalAmount > 9999999999.99) return 'The purchase total exceeds the supported amount.';

    const amountPaid = this.amountPaid();
    if (amountPaid === null || !Number.isFinite(amountPaid) || amountPaid < 0) {
      return 'Enter a valid amount paid.';
    }
    if (amountPaid > totalAmount) return 'Amount paid cannot exceed the purchase total.';
    return null;
  }

  private resetPurchaseForm(): void {
    this.supplierId.set(null);
    this.purchaseDate.set(this.toLocalDateValue(new Date()));
    this.amountPaid.set(0);
    this.draftItems.set([{ productId: null, quantity: null, unitCost: null }]);
    this.submitError.set(null);
  }

  private getPurchaseErrorMessage(error: unknown, action: 'save' | 'details'): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'Could not reach the backend. Check that it is running and try again.';
      }
      if (error.status === 400 && action === 'save') {
        const backendMessage = error.error?.message;
        if (
          backendMessage === DUPLICATE_PRODUCT_ERROR ||
          (Array.isArray(backendMessage) && backendMessage.includes(DUPLICATE_PRODUCT_ERROR))
        ) {
          return DUPLICATE_PRODUCT_ERROR;
        }
        return 'Some purchase details are invalid. Check quantities, unit costs, and amount paid.';
      }
      if (error.status === 404) {
        return action === 'save'
          ? 'The selected supplier or product could not be found. Reload the options and try again.'
          : 'This purchase could not be found. Reload the purchase list and try again.';
      }
      if (error.status === 409 && action === 'save') {
        if (
          error.error?.message ===
          'This idempotency key was already used for a different purchase.'
        ) {
          return 'This retry key belongs to a different purchase. Check purchase history before starting a new request.';
        }
        return 'Stock or purchase data changed. Refresh the options and try again.';
      }
    }
    return action === 'save'
      ? 'The purchase could not be saved. Please try again.'
      : 'Purchase details could not be loaded. Please try again.';
  }

  private roundMoney(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  private toLocalDateValue(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
