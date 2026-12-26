import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Product, ProductInput } from './product.model';
import { ProductApiService } from './product-api.service';

interface DialogData {
  product?: Product;
  nextId: number;
}

@Component({
  selector: 'app-product-form-dialog',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  template: `
    <div class="dialog-shell">
      <div class="dialog-header">
        <div>
          <span class="dialog-kicker">Product details</span>
          <h2>{{ data.product ? 'Edit product' : 'Add product' }}</h2>
        </div>
        <button mat-icon-button type="button" mat-dialog-close aria-label="Close" [disabled]="isSaving()">
          <span class="material-icons">close</span>
        </button>
      </div>

      <form [formGroup]="form" (ngSubmit)="submit()">
        <div class="dialog-form-grid">
          <mat-form-field appearance="outline">
            <mat-label>Product Name</mat-label>
            <input matInput formControlName="name" placeholder="Enter product name" />
            @if (form.controls.name.hasError('required')) {
              <mat-error>Product name is required</mat-error>
            }
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>SKU</mat-label>
            <input matInput formControlName="sku" placeholder="e.g. ATT-5KG" />
            @if (form.controls.sku.hasError('required')) {
              <mat-error>SKU is required</mat-error>
            }
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Category</mat-label>
            <mat-select formControlName="category">
              @for (category of categories; track category) {
                <mat-option [value]="category">{{ category }}</mat-option>
              }
            </mat-select>
            @if (form.controls.category.hasError('required')) {
              <mat-error>Category is required</mat-error>
            }
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Unit</mat-label>
            <mat-select formControlName="unit">
              @for (unit of units; track unit) {
                <mat-option [value]="unit">{{ unit }}</mat-option>
              }
            </mat-select>
            @if (form.controls.unit.hasError('required')) {
              <mat-error>Unit is required</mat-error>
            }
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Cost Price</mat-label>
            <span matTextPrefix>₹&nbsp;</span>
            <input matInput type="number" min="0.01" formControlName="costPrice" />
            @if (form.controls.costPrice.hasError('required')) {
              <mat-error>Cost price is required</mat-error>
            }
            @if (form.controls.costPrice.hasError('min')) {
              <mat-error>Cost price must be greater than zero</mat-error>
            }
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Selling Price</mat-label>
            <span matTextPrefix>₹&nbsp;</span>
            <input matInput type="number" min="0.01" formControlName="sellingPrice" />
            @if (form.controls.sellingPrice.hasError('required')) {
              <mat-error>Selling price is required</mat-error>
            }
            @if (form.controls.sellingPrice.hasError('min')) {
              <mat-error>Selling price must be greater than zero</mat-error>
            }
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Stock Quantity</mat-label>
            <input matInput type="number" min="0" formControlName="stockQuantity" />
            @if (form.controls.stockQuantity.hasError('required')) {
              <mat-error>Stock quantity is required</mat-error>
            }
            @if (form.controls.stockQuantity.hasError('min')) {
              <mat-error>Stock cannot be negative</mat-error>
            }
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Minimum Stock Level</mat-label>
            <input matInput type="number" min="0" formControlName="minimumStockLevel" />
            @if (form.controls.minimumStockLevel.hasError('required')) {
              <mat-error>Minimum stock level is required</mat-error>
            }
            @if (form.controls.minimumStockLevel.hasError('min')) {
              <mat-error>Minimum stock cannot be negative</mat-error>
            }
          </mat-form-field>
        </div>

        @if (submitError()) {
          <p class="submit-error" role="alert">{{ submitError() }}</p>
        }

        <div class="dialog-actions">
          <button mat-button type="button" mat-dialog-close [disabled]="isSaving()">Cancel</button>
          <button mat-flat-button type="submit" [disabled]="form.invalid || isSaving()">
            {{ isSaving() ? 'Saving...' : data.product ? 'Save changes' : 'Add product' }}
          </button>
        </div>
      </form>
    </div>
  `,
  styles: [`
    .dialog-shell { width: min(720px, calc(100vw - 32px)); padding: 22px; box-sizing: border-box; background: var(--theme-surface); color: var(--theme-text-primary); }
    .dialog-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 18px; }
    .dialog-header h2 { margin: 3px 0 0; color: var(--theme-heading); font-size: 22px; }
    .dialog-kicker { color: var(--theme-primary); font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .7px; }
    .dialog-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 14px; }
    mat-form-field { width: 100%; }
    .submit-error { color: var(--theme-danger); font-size: 13px; margin: 0 0 12px; }
    .dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
    @media (max-width: 600px) { .dialog-shell { width: calc(100vw - 16px); padding: 16px; } .dialog-form-grid { grid-template-columns: 1fr; } }
  `],
})
export class ProductFormDialog {
  private readonly fb = inject(FormBuilder);
  private readonly dialogRef = inject(MatDialogRef<ProductFormDialog>);
  private readonly productApi = inject(ProductApiService);
  private readonly destroyRef = inject(DestroyRef);
  readonly data = inject<DialogData>(MAT_DIALOG_DATA);
  readonly isSaving = signal(false);
  readonly submitError = signal<string | null>(null);

  readonly categories = [
    'Grocery',
    'Dairy',
    'Snacks',
    'Beverages',
    'Personal Care',
    'Household Items',
    'Fruits & Vegetables',
    'Other',
  ];
  readonly units = ['Piece', 'Pack', 'kg', 'Litre', 'Dozen'];

  readonly form = this.fb.nonNullable.group({
    name: [this.data.product?.name ?? '', Validators.required],
    sku: [this.data.product?.sku ?? '', Validators.required],
    category: [this.data.product?.category ?? '', Validators.required],
    unit: [this.data.product?.unit ?? 'Piece', Validators.required],
    costPrice: [this.data.product?.costPrice ?? null as number | null, [Validators.required, Validators.min(0.01)]],
    sellingPrice: [this.data.product?.sellingPrice ?? null as number | null, [Validators.required, Validators.min(0.01)]],
    stockQuantity: [this.data.product?.stockQuantity ?? null as number | null, [Validators.required, Validators.min(0)]],
    minimumStockLevel: [this.data.product?.minimumStockLevel ?? null as number | null, [Validators.required, Validators.min(0)]],
  });

  submit(): void {
    if (this.isSaving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    const productData: Omit<ProductInput, 'stockQuantity'> = {
      name: value.name.trim(),
      sku: value.sku.trim().toUpperCase(),
      category: value.category,
      unit: value.unit,
      costPrice: Number(value.costPrice),
      sellingPrice: Number(value.sellingPrice),
      minimumStockLevel: Number(value.minimumStockLevel),
    };

    const isEditing = Boolean(this.data.product);
    this.isSaving.set(true);
    this.submitError.set(null);
    const request = this.data.product
      ? this.productApi.updateProduct(this.data.product.id, {
          ...productData,
          ...(Number(value.stockQuantity) === this.data.product.stockQuantity
            ? {}
            : { stockQuantity: Number(value.stockQuantity) }),
        })
      : this.productApi.createProduct({
          ...productData,
          stockQuantity: Number(value.stockQuantity),
        });

    request
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (savedProduct) => {
          this.isSaving.set(false);
          this.dialogRef.close(savedProduct);
        },
        error: (error: unknown) => {
          console.error('Failed to save product.', error);
          this.isSaving.set(false);
          this.submitError.set(this.getSaveErrorMessage(error, isEditing));
        },
      });
  }

  private getSaveErrorMessage(error: unknown, isEditing: boolean): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'Could not reach the backend. Check that it is running and try again.';
      }
      if (error.status === 400) {
        return 'Some product details are invalid. Check the prices and stock values.';
      }
      if (error.status === 409) {
        return isEditing
          ? 'The product could not be updated because its SKU may already be in use or its stock changed. Refresh and try again.'
          : 'That SKU already exists. Please enter a unique SKU.';
      }
      if (error.status === 404 && isEditing) {
        return 'This product no longer exists. Reload the product list and try again.';
      }
    }
    return `The product could not be ${isEditing ? 'updated' : 'saved'}. Please try again.`;
  }
}
