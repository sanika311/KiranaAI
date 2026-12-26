import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { finalize } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Product, ProductListStatus } from './product.model';
import { ProductFormDialog } from './product-form-dialog';
import { ProductApiService } from './product-api.service';

@Component({
  selector: 'app-products',
  imports: [
    DecimalPipe,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
  ],
  styleUrl: './products.scss',
  template: `
    <main class="products-page">
      <section class="demo-banner">
        <mat-icon>science</mat-icon>
        <span><strong>Backend products</strong> - Add, edit and delete are saved to PostgreSQL</span>
      </section>

      <div class="page-header">
        <div>
          <span class="page-kicker">Inventory</span>
          <h1>Products</h1>
          <p>Manage your product catalog and stock levels</p>
        </div>
        <button mat-flat-button type="button" class="add-button" (click)="openProductForm()">
          <mat-icon>add</mat-icon>
          Add Product
        </button>
      </div>

      <mat-card class="products-card">
        <div class="toolbar">
          <mat-form-field appearance="outline" class="search-field">
            <mat-icon matPrefix>search</mat-icon>
            <mat-label>Search name or SKU</mat-label>
            <input matInput [(ngModel)]="searchText" (ngModelChange)="applyFilters()" />
          </mat-form-field>

          <mat-form-field appearance="outline" class="filter-field">
            <mat-label>Category</mat-label>
            <mat-select [(ngModel)]="categoryFilter" (ngModelChange)="applyFilters()">
              <mat-option value="All">All categories</mat-option>
              @for (category of categories(); track category) {
                <mat-option [value]="category">{{ category }}</mat-option>
              }
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline" class="filter-field">
            <mat-label>Stock filter</mat-label>
            <mat-select [(ngModel)]="stockFilter" (ngModelChange)="applyFilters()">
              <mat-option value="All">All stock levels</mat-option>
              <mat-option value="Low">Low stock</mat-option>
              <mat-option value="Out">Out of stock</mat-option>
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline" class="filter-field">
            <mat-label>Product status</mat-label>
            <mat-select [(ngModel)]="productStatus" (ngModelChange)="loadProducts()">
              <mat-option value="active">Active products</mat-option>
              <mat-option value="inactive">Archived products</mat-option>
            </mat-select>
          </mat-form-field>

          <span class="result-count">
            {{ isLoading() ? 'Loading products...' : filteredProducts().length + ' products' }}
          </span>
        </div>

        <div class="table-wrap">
          <table class="products-table">
            <thead>
              <tr>
                <th>Product ID</th>
                <th>Product Name</th>
                <th>Category</th>
                <th>SKU</th>
                <th>Cost Price</th>
                <th>Selling Price</th>
                <th>Stock Quantity</th>
                <th>Minimum Stock Level</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              @if (isLoading()) {
                <tr>
                  <td colspan="10" class="empty-state" aria-live="polite">
                    <mat-icon>sync</mat-icon>
                    <strong>Loading products</strong>
                    <span>Fetching products from the backend.</span>
                  </td>
                </tr>
              } @else if (loadError()) {
                <tr>
                  <td colspan="10" class="empty-state" role="alert">
                    <mat-icon>error_outline</mat-icon>
                    <strong>Products could not be loaded</strong>
                    <span>{{ loadError() }}</span>
                    <button mat-button type="button" (click)="loadProducts()">Try again</button>
                  </td>
                </tr>
              } @else {
                @for (product of filteredProducts(); track product.id) {
                  <tr>
                    <td><span class="product-id">PRD-{{ product.id.toString().padStart(4, '0') }}</span></td>
                    <td>
                      <div class="product-name"><span class="product-icon"><mat-icon>inventory_2</mat-icon></span><strong>{{ product.name }}</strong></div>
                    </td>
                    <td>{{ product.category }}</td>
                    <td><span class="sku">{{ product.sku }}</span></td>
                    <td>₹{{ product.costPrice | number:'1.2-2' }}</td>
                    <td><strong>₹{{ product.sellingPrice | number:'1.2-2' }}</strong></td>
                    <td>
                      <span class="stock-value" [class.danger]="product.stockQuantity === 0" [class.warning]="product.stockQuantity > 0 && product.stockQuantity <= product.minimumStockLevel">
                        {{ product.stockQuantity }} {{ product.unit }}
                      </span>
                    </td>
                    <td>{{ product.minimumStockLevel }} {{ product.unit }}</td>
                    <td>
                      <span class="status" [class.out]="getStatus(product) === 'Out of Stock'" [class.low]="getStatus(product) === 'Low Stock'">
                        {{ getStatus(product) }}
                      </span>
                      <span class="activity-status" [class.inactive]="!product.isActive">
                        {{ product.isActive ? 'Active' : 'Inactive' }}
                      </span>
                    </td>
                    <td>
                      <div class="actions">
                        <button mat-icon-button type="button" (click)="openProductForm(product)" [disabled]="isProductActionPending(product.id)" aria-label="Edit product">
                          <mat-icon>edit</mat-icon>
                        </button>
                        @if (product.isActive) {
                          <button mat-icon-button type="button" (click)="changeProductActiveState(product, false)" [disabled]="isProductActionPending(product.id)" aria-label="Archive product">
                            <mat-icon>archive</mat-icon>
                          </button>
                        } @else {
                          <button mat-icon-button type="button" (click)="changeProductActiveState(product, true)" [disabled]="isProductActionPending(product.id)" aria-label="Reactivate product">
                            <mat-icon>unarchive</mat-icon>
                          </button>
                        }
                        <button mat-icon-button type="button" class="delete-action" (click)="deleteProduct(product)" [disabled]="isProductActionPending(product.id)" aria-label="Delete product">
                          <mat-icon>delete</mat-icon>
                        </button>
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="10" class="empty-state">
                      <mat-icon>inventory_2</mat-icon>
                      <strong>No products found</strong>
                      <span>Try changing your search or filters.</span>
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
})
export class Products implements OnInit {
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly productApi = inject(ProductApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected searchText = '';
  protected productStatus: ProductListStatus = 'active';
  protected categoryFilter = 'All';
  protected stockFilter = 'All';
  protected readonly products = signal<Product[]>([]);
  protected readonly isLoading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly pendingProductActionIds = signal<ReadonlySet<number>>(new Set());
  protected readonly categories = computed(() =>
    [...new Set(this.products().map((product) => product.category))].sort(),
  );

  protected readonly filteredProducts = signal<Product[]>([]);

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.searchText = params.get('search') ?? '';
      this.applyFilters();
    });
    this.loadProducts();
  }

  protected loadProducts(): void {
    this.isLoading.set(true);
    this.loadError.set(null);

    this.productApi
      .getProducts(this.productStatus)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (products) => {
          this.products.set(products);
          this.isLoading.set(false);
          this.applyFilters();
        },
        error: (error: unknown) => {
          console.error('Failed to load products from the backend.', error);
          this.loadError.set(
            'Check that the backend is running at http://localhost:3000, then try again.',
          );
          this.isLoading.set(false);
        },
      });
  }

  protected applyFilters(): void {
    const search = this.searchText.trim().toLowerCase();
    this.filteredProducts.set(this.products().filter((product) => {
      const matchesSearch = !search || product.name.toLowerCase().includes(search) || product.sku.toLowerCase().includes(search);
      const matchesCategory = this.categoryFilter === 'All' || product.category === this.categoryFilter;
      const matchesStock =
        this.stockFilter === 'All' ||
        (this.stockFilter === 'Low' && product.stockQuantity > 0 && product.stockQuantity <= product.minimumStockLevel) ||
        (this.stockFilter === 'Out' && product.stockQuantity === 0);
      return matchesSearch && matchesCategory && matchesStock;
    }));
  }

  protected getStatus(product: Product): 'In Stock' | 'Low Stock' | 'Out of Stock' {
    if (product.stockQuantity === 0) return 'Out of Stock';
    if (product.stockQuantity <= product.minimumStockLevel) return 'Low Stock';
    return 'In Stock';
  }

  protected openProductForm(product?: Product): void {
    const nextId = Math.max(...this.products().map((item) => item.id), 1000) + 1;
    const dialogRef = this.dialog.open(ProductFormDialog, {
      width: '720px',
      maxWidth: 'calc(100vw - 16px)',
      data: { product, nextId },
    });

    dialogRef.afterClosed().subscribe((savedProduct: Product | undefined) => {
      if (!savedProduct) return;
      const action = product ? 'updated' : 'added';
      this.snackBar.open(`${savedProduct.name} was ${action} successfully.`, 'Close', {
        duration: 4000,
      });
      if (!product) this.productStatus = 'active';
      this.loadProducts();
      this.applyFilters();
    });
  }

  protected isProductActionPending(id: number): boolean {
    return this.pendingProductActionIds().has(id);
  }

  protected changeProductActiveState(product: Product, isActive: boolean): void {
    if (this.isProductActionPending(product.id)) return;

    const action = isActive ? 'reactivate' : 'archive';
    const confirmationMessage = isActive
      ? `Reactivate ${product.name}? It will return to the active products list.`
      : `Archive ${product.name}? It will be hidden from the active list. Sales, purchase, and inventory history will be preserved.`;
    const confirmed = window.confirm(confirmationMessage);
    if (!confirmed) return;

    this.setProductActionPending(product.id, true);
    const request = isActive
      ? this.productApi.reactivateProduct(product.id)
      : this.productApi.deactivateProduct(product.id);

    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.setProductActionPending(product.id, false)),
      )
      .subscribe({
        next: () => {
          const result = action === 'archive' ? 'archived' : 'reactivated';
          this.snackBar.open(`${product.name} was ${result}.`, 'Close', {
            duration: 4000,
          });
          this.loadProducts();
        },
        error: (error: unknown) => {
          console.error(`Failed to ${action} product.`, error);
          this.snackBar.open(this.getProductStatusErrorMessage(error, action), 'Close', {
            duration: 5000,
          });
        },
      });
  }

  protected deleteProduct(product: Product): void {
    if (this.isProductActionPending(product.id)) return;

    const confirmed = window.confirm(
      `Delete ${product.name}? This will remove it from your product catalog.`,
    );
    if (!confirmed) return;

    this.setProductActionPending(product.id, true);
    this.productApi
      .deleteProduct(product.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.setProductActionPending(product.id, false)),
      )
      .subscribe({
        next: () => {
          this.snackBar.open(`${product.name} was deleted successfully.`, 'Close', {
            duration: 4000,
          });
          this.loadProducts();
        },
        error: (error: unknown) => {
          console.error('Failed to delete product from the backend.', error);
          this.snackBar.open(this.getDeleteErrorMessage(error), 'Close', {
            duration: 5000,
          });
        },
      });
  }

  private getDeleteErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'Could not reach the backend. Check that it is running and try again.';
      }
      if (error.status === 404) {
        return 'This product could not be found. Reload the product list and try again.';
      }
      if (error.status === 409) {
        return 'This product is used in sales, purchases, or inventory history and cannot be deleted.';
      }
    }
    return 'The product could not be deleted. Please try again.';
  }

  private getProductStatusErrorMessage(error: unknown, action: 'archive' | 'reactivate'): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'Could not reach the backend. Check that it is running and try again.';
      }
      if (error.status === 404) {
        return 'This product could not be found. Reload the product list and try again.';
      }
    }
    return `The product could not be ${action === 'archive' ? 'archived' : 'reactivated'}. Please try again.`;
  }

  private setProductActionPending(id: number, isPending: boolean): void {
    this.pendingProductActionIds.update((ids) => {
      const updatedIds = new Set(ids);
      if (isPending) updatedIds.add(id);
      else updatedIds.delete(id);
      return updatedIds;
    });
  }
}
