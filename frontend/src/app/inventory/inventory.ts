import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { forkJoin } from 'rxjs';
import { Product, ProductListStatus } from '../products/product.model';
import { ProductApiService } from '../products/product-api.service';
import { InventoryApiService } from './inventory-api.service';
import {
  InventoryProductStock,
  InventorySummary,
  InventoryTransaction,
  InventoryTransactionType,
} from './inventory.model';

@Component({
  selector: 'app-inventory-page',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
  ],
  template: `
    <main class="inventory-page">
      <header class="page-header">
        <div>
          <span class="page-kicker">KiranaAI workspace</span>
          <h1>Inventory</h1>
          <p>Monitor current stock, stock alerts, and product movements.</p>
        </div>
      </header>

      @if (summaryError()) {
        <div class="error-banner" role="alert">
          <mat-icon>error_outline</mat-icon>
          <span>{{ summaryError() }}</span>
          <button mat-button type="button" (click)="loadSummary()">Retry</button>
        </div>
      }

      <section class="metric-grid" aria-label="Inventory summary">
        <mat-card class="metric-card">
          <span>Total active products</span>
          <strong>{{ isLoadingSummary() ? '…' : summary()?.totalActiveProducts ?? '—' }}</strong>
          <mat-icon>inventory_2</mat-icon>
        </mat-card>
        <mat-card class="metric-card warning-metric">
          <span>Low stock products</span>
          <strong>{{ isLoadingSummary() ? '…' : summary()?.totalLowStockProducts ?? '—' }}</strong>
          <mat-icon>warning</mat-icon>
        </mat-card>
        <mat-card class="metric-card danger-metric">
          <span>Out of stock products</span>
          <strong>{{ isLoadingSummary() ? '…' : summary()?.totalOutOfStockProducts ?? '—' }}</strong>
          <mat-icon>remove_shopping_cart</mat-icon>
        </mat-card>
        <mat-card class="metric-card">
          <span>Total inventory value</span>
          <strong>
            {{ isLoadingSummary() ? '…' : summary() ? ('₹' + (summary()!.totalInventoryValue | number:'1.2-2')) : '—' }}
          </strong>
          <mat-icon>payments</mat-icon>
        </mat-card>
      </section>

      <section class="alert-section" aria-label="Stock alerts">
        <div class="section-heading">
          <div>
            <h2>Stock alerts</h2>
            <p>Based on active products and their minimum stock levels.</p>
          </div>
          @if (!isLoadingProducts() && !productsError()) {
            <span class="result-count">{{ activeProducts().length }} active products checked</span>
          }
        </div>

        @if (isLoadingProducts()) {
          <p class="loading-message" role="status">Loading product stock…</p>
        } @else if (productsError()) {
          <div class="error-banner" role="alert">
            <mat-icon>error_outline</mat-icon>
            <span>{{ productsError() }}</span>
            <button mat-button type="button" (click)="loadProducts()">Retry</button>
          </div>
        } @else {
          <div class="alert-grid">
            <mat-card class="alert-card low-alert">
              <div class="alert-heading">
                <mat-icon>warning</mat-icon>
                <div><h3>Low stock</h3><span>{{ lowStockProducts().length }} products</span></div>
              </div>
              <ul>
                @for (product of lowStockProducts(); track product.id) {
                  <li>
                    <span><strong>{{ product.name }}</strong><small>{{ product.sku }}</small></span>
                    <span class="stock-alert-value">{{ product.stockQuantity }} / {{ product.minimumStockLevel }} {{ product.unit }}</span>
                    <button mat-button type="button" (click)="loadProductStock(product.id)">Details</button>
                  </li>
                } @empty {
                  <li class="no-alert">No low-stock products.</li>
                }
              </ul>
            </mat-card>

            <mat-card class="alert-card out-alert">
              <div class="alert-heading">
                <mat-icon>remove_shopping_cart</mat-icon>
                <div><h3>Out of stock</h3><span>{{ outOfStockProducts().length }} products</span></div>
              </div>
              <ul>
                @for (product of outOfStockProducts(); track product.id) {
                  <li>
                    <span><strong>{{ product.name }}</strong><small>{{ product.sku }}</small></span>
                    <span class="stock-alert-value">0 {{ product.unit }}</span>
                    <button mat-button type="button" (click)="loadProductStock(product.id)">Details</button>
                  </li>
                } @empty {
                  <li class="no-alert">No out-of-stock products.</li>
                }
              </ul>
            </mat-card>
          </div>
        }
      </section>

      @if (selectedProductId() !== null || productDetailsLoading() || productDetailsError()) {
        <mat-card class="details-card">
          <div class="section-heading">
            <div>
              <h2>Product stock details</h2>
              @if (productDetails()) {
                <p>{{ productDetails()!.name }} · {{ productDetails()!.sku }}</p>
              }
            </div>
            <mat-form-field appearance="outline" class="product-picker">
              <mat-label>Select product</mat-label>
              <mat-select
                [ngModel]="selectedProductId()"
                (ngModelChange)="loadProductStock($event)"
                [ngModelOptions]="{ standalone: true }"
                [disabled]="isLoadingProducts() || productsError() !== null"
              >
                @for (product of products(); track product.id) {
                  <mat-option [value]="product.id">{{ product.name }} · {{ product.sku }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          </div>
          @if (productDetailsLoading()) {
            <p class="loading-message" role="status">Loading product stock details…</p>
          } @else if (productDetailsError()) {
            <div class="error-banner" role="alert">
              <mat-icon>error_outline</mat-icon>
              <span>{{ productDetailsError() }}</span>
              @if (selectedProductId() !== null) {
                <button mat-button type="button" (click)="loadProductStock(selectedProductId()!)">Retry</button>
              }
            </div>
          } @else if (productDetails(); as product) {
            <div class="product-detail-grid">
              <div><span>Current stock</span><strong>{{ product.stockQuantity }} {{ product.unit }}</strong></div>
              <div><span>Minimum stock level</span><strong>{{ product.minimumStockLevel }} {{ product.unit }}</strong></div>
              <div><span>Cost price</span><strong>₹{{ product.costPrice | number:'1.2-2' }}</strong></div>
              <div><span>Selling price</span><strong>₹{{ product.sellingPrice | number:'1.2-2' }}</strong></div>
              <div class="value-highlight"><span>Estimated inventory value</span><strong>₹{{ product.estimatedInventoryValue | number:'1.2-2' }}</strong></div>
            </div>
          }
        </mat-card>
      }

      <mat-card class="transactions-card">
        <div class="section-heading transactions-heading">
          <div>
            <h2>Stock movement history</h2>
            <p>Incoming and outgoing changes recorded by sales, purchases, and adjustments.</p>
          </div>
          <div class="filters">
            <mat-form-field appearance="outline">
              <mat-label>Product</mat-label>
              <mat-select
                [ngModel]="transactionProductId()"
                (ngModelChange)="setTransactionProductFilter($event)"
                [ngModelOptions]="{ standalone: true }"
              >
                <mat-option [value]="null">All products</mat-option>
                @for (product of products(); track product.id) {
                  <mat-option [value]="product.id">{{ product.name }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Movement type</mat-label>
              <mat-select
                [ngModel]="transactionType()"
                (ngModelChange)="setTransactionTypeFilter($event)"
                [ngModelOptions]="{ standalone: true }"
              >
                <mat-option value="">All movement types</mat-option>
                <mat-option value="PURCHASE_IN">Purchase in</mat-option>
                <mat-option value="ADJUSTMENT_IN">Adjustment in</mat-option>
                <mat-option value="SALE_OUT">Sale out</mat-option>
                <mat-option value="ADJUSTMENT_OUT">Adjustment out</mat-option>
              </mat-select>
            </mat-form-field>
          </div>
        </div>

        <div class="table-wrap">
          <table class="transactions-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Movement</th>
                <th>Quantity</th>
                <th>Date &amp; time</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              @if (isLoadingTransactions()) {
                <tr>
                  <td colspan="5" class="empty-state" aria-live="polite">
                    <mat-icon>sync</mat-icon>
                    <strong>Loading stock movements</strong>
                    <span>Fetching inventory history from the backend.</span>
                  </td>
                </tr>
              } @else if (transactionsError()) {
                <tr>
                  <td colspan="5" class="empty-state" role="alert">
                    <mat-icon>error_outline</mat-icon>
                    <strong>Stock movements could not be loaded</strong>
                    <span>{{ transactionsError() }}</span>
                    <button mat-button type="button" (click)="loadTransactions()">Try again</button>
                  </td>
                </tr>
              } @else {
                @for (transaction of transactions(); track transaction.id) {
                  <tr>
                    <td><strong>{{ transaction.productName }}</strong><small>Product #{{ transaction.productId }}</small></td>
                    <td>
                      <span class="movement-badge" [class.incoming]="isIncoming(transaction.type)" [class.outgoing]="!isIncoming(transaction.type)">
                        {{ transaction.type }}
                      </span>
                    </td>
                    <td class="quantity-cell" [class.incoming-text]="isIncoming(transaction.type)" [class.outgoing-text]="!isIncoming(transaction.type)">
                      {{ isIncoming(transaction.type) ? '+' : '-' }}{{ transaction.quantity }}
                    </td>
                    <td>{{ transaction.createdAt | date:'medium':'Asia/Kolkata' }}</td>
                    <td>{{ transaction.note || '—' }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="5" class="empty-state">
                      <mat-icon>history</mat-icon>
                      <strong>No stock movements found</strong>
                      <span>Try changing the filters or record a purchase or sale.</span>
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
  styleUrl: './inventory.scss',
})
export class InventoryPage implements OnInit {
  private readonly inventoryApi = inject(InventoryApiService);
  private readonly productApi = inject(ProductApiService);
  private readonly destroyRef = inject(DestroyRef);
  private transactionRequestId = 0;
  private productDetailsRequestId = 0;

  protected readonly summary = signal<InventorySummary | null>(null);
  protected readonly isLoadingSummary = signal(true);
  protected readonly summaryError = signal<string | null>(null);
  protected readonly products = signal<Product[]>([]);
  protected readonly isLoadingProducts = signal(true);
  protected readonly productsError = signal<string | null>(null);
  protected readonly transactions = signal<InventoryTransaction[]>([]);
  protected readonly isLoadingTransactions = signal(true);
  protected readonly transactionsError = signal<string | null>(null);
  protected readonly transactionProductId = signal<number | null>(null);
  protected readonly transactionType = signal<InventoryTransactionType | ''>('');
  protected readonly selectedProductId = signal<number | null>(null);
  protected readonly productDetails = signal<InventoryProductStock | null>(null);
  protected readonly productDetailsLoading = signal(false);
  protected readonly productDetailsError = signal<string | null>(null);

  protected readonly activeProducts = computed(() => this.products().filter((product) => product.isActive));
  protected readonly lowStockProducts = computed(() =>
    this.activeProducts().filter(
      (product) => product.stockQuantity > 0 && product.stockQuantity <= product.minimumStockLevel,
    ),
  );
  protected readonly outOfStockProducts = computed(() =>
    this.activeProducts().filter((product) => product.stockQuantity === 0),
  );

  ngOnInit(): void {
    this.loadSummary();
    this.loadProducts();
    this.loadTransactions();
  }

  protected loadSummary(): void {
    this.isLoadingSummary.set(true);
    this.summaryError.set(null);
    this.inventoryApi
      .getSummary()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (summary) => {
          this.summary.set(summary);
          this.isLoadingSummary.set(false);
        },
        error: (error: unknown) => {
          console.error('Failed to load inventory summary.', error);
          this.summaryError.set(this.getLoadErrorMessage(error, 'summary'));
          this.isLoadingSummary.set(false);
        },
      });
  }

  protected loadProducts(): void {
    this.isLoadingProducts.set(true);
    this.productsError.set(null);
    forkJoin({
      active: this.productApi.getProducts('active'),
      inactive: this.productApi.getProducts('inactive'),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ active, inactive }) => {
          const products = [...active, ...inactive].sort((a, b) => a.name.localeCompare(b.name));
          this.products.set(products);
          this.isLoadingProducts.set(false);
          const initialProductId =
            this.selectedProductId() ??
            active[0]?.id ??
            products[0]?.id ??
            null;
          if (initialProductId !== null) this.loadProductStock(initialProductId);
        },
        error: (error: unknown) => {
          console.error('Failed to load inventory products.', error);
          this.productsError.set(this.getLoadErrorMessage(error, 'products'));
          this.isLoadingProducts.set(false);
        },
      });
  }

  protected loadTransactions(): void {
    const requestId = ++this.transactionRequestId;
    this.isLoadingTransactions.set(true);
    this.transactionsError.set(null);
    const filters = {
      ...(this.transactionProductId() === null ? {} : { productId: this.transactionProductId()! }),
      ...(this.transactionType() === '' ? {} : { transactionType: this.transactionType() as InventoryTransactionType }),
    };
    this.inventoryApi
      .getTransactions(filters)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (transactions) => {
          if (requestId !== this.transactionRequestId) return;
          this.transactions.set(transactions);
          this.isLoadingTransactions.set(false);
        },
        error: (error: unknown) => {
          if (requestId !== this.transactionRequestId) return;
          console.error('Failed to load inventory transactions.', error);
          this.transactionsError.set(this.getLoadErrorMessage(error, 'transactions'));
          this.isLoadingTransactions.set(false);
        },
      });
  }

  protected setTransactionProductFilter(productId: number | null): void {
    this.transactionProductId.set(productId);
    this.loadTransactions();
  }

  protected setTransactionTypeFilter(type: InventoryTransactionType | ''): void {
    this.transactionType.set(type);
    this.loadTransactions();
  }

  protected loadProductStock(id: number): void {
    const requestId = ++this.productDetailsRequestId;
    this.selectedProductId.set(id);
    this.productDetails.set(null);
    this.productDetailsError.set(null);
    this.productDetailsLoading.set(true);
    this.inventoryApi
      .getProductStock(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (product) => {
          if (requestId !== this.productDetailsRequestId) return;
          this.productDetails.set(product);
          this.productDetailsLoading.set(false);
        },
        error: (error: unknown) => {
          if (requestId !== this.productDetailsRequestId) return;
          console.error(`Failed to load stock details for product ${id}.`, error);
          this.productDetailsError.set(this.getLoadErrorMessage(error, 'product'));
          this.productDetailsLoading.set(false);
        },
      });
  }

  protected isIncoming(type: InventoryTransactionType): boolean {
    return type === 'PURCHASE_IN' || type === 'ADJUSTMENT_IN';
  }

  private getLoadErrorMessage(
    error: unknown,
    resource: 'summary' | 'products' | 'transactions' | 'product',
  ): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'Could not reach the backend. Check that it is running and try again.';
      }
      if (error.status === 404 && resource === 'product') {
        return 'This product could not be found. Refresh the product list and try again.';
      }
    }
    const resourceName = {
      summary: 'inventory summary',
      products: 'products',
      transactions: 'stock movements',
      product: 'product stock details',
    }[resource];
    return `The ${resourceName} could not be loaded. Please try again.`;
  }
}
