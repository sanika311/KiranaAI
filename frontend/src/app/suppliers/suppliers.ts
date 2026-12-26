import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { SupplierApiService } from './supplier-api.service';
import { Supplier, SupplierInput } from './supplier.model';

@Component({
  selector: 'app-suppliers-page',
  standalone: true,
  imports: [FormsModule, MatButtonModule, MatCardModule, MatIconModule],
  templateUrl: './suppliers.html',
  styleUrl: './suppliers.scss',
})
export class SuppliersPage implements OnInit {
  private readonly supplierApi = inject(SupplierApiService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly suppliers = signal<Supplier[]>([]);
  protected readonly isLoading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly showForm = signal(false);
  protected readonly editingSupplier = signal<Supplier | null>(null);
  protected readonly isSaving = signal(false);
  protected readonly submitError = signal<string | null>(null);
  protected readonly pendingDeleteId = signal<number | null>(null);
  protected readonly operationError = signal<string | null>(null);
  protected readonly successMessage = signal<string | null>(null);
  protected readonly formName = signal('');
  protected readonly formPhone = signal('');
  protected readonly formAddress = signal('');

  ngOnInit(): void {
    this.loadSuppliers();
  }

  protected loadSuppliers(): void {
    this.isLoading.set(true);
    this.loadError.set(null);
    this.supplierApi
      .getSuppliers()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (suppliers) => {
          this.suppliers.set(suppliers);
          this.isLoading.set(false);
        },
        error: (error: unknown) => {
          console.error('Failed to load suppliers.', error);
          this.loadError.set(this.getApiErrorMessage(error, 'Suppliers could not be loaded.'));
          this.isLoading.set(false);
        },
      });
  }

  protected openAddForm(): void {
    if (this.isBusy()) return;
    this.editingSupplier.set(null);
    this.formName.set('');
    this.formPhone.set('');
    this.formAddress.set('');
    this.submitError.set(null);
    this.successMessage.set(null);
    this.showForm.set(true);
  }

  protected editSupplier(supplier: Supplier): void {
    if (this.isBusy()) return;
    this.editingSupplier.set(supplier);
    this.formName.set(supplier.name);
    this.formPhone.set(supplier.phone ?? '');
    this.formAddress.set(supplier.address ?? '');
    this.submitError.set(null);
    this.successMessage.set(null);
    this.showForm.set(true);
  }

  protected closeForm(): void {
    if (this.isSaving()) return;
    this.showForm.set(false);
    this.submitError.set(null);
  }

  protected saveSupplier(): void {
    if (this.isSaving()) return;

    const name = this.formName().trim();
    const phone = this.formPhone().trim();
    const address = this.formAddress().trim();
    if (!name) {
      this.submitError.set('Supplier name is required.');
      return;
    }
    if (name.length > 160 || phone.length > 30 || address.length > 255) {
      this.submitError.set('Supplier name, phone, or address exceeds the allowed length.');
      return;
    }

    const supplierData: SupplierInput = {
      name,
      phone: phone || null,
      address: address || null,
    };
    const editingSupplier = this.editingSupplier();
    const request = editingSupplier
      ? this.supplierApi.updateSupplier(editingSupplier.id, supplierData)
      : this.supplierApi.createSupplier(supplierData);

    this.isSaving.set(true);
    this.submitError.set(null);
    this.successMessage.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (savedSupplier) => {
        this.isSaving.set(false);
        this.showForm.set(false);
        this.editingSupplier.set(null);
        this.successMessage.set(
          `${savedSupplier.name} was ${editingSupplier ? 'updated' : 'added'} successfully.`,
        );
        this.loadSuppliers();
      },
      error: (error: unknown) => {
        console.error('Failed to save supplier.', error);
        this.isSaving.set(false);
        this.submitError.set(
          this.getApiErrorMessage(
            error,
            `The supplier could not be ${editingSupplier ? 'updated' : 'saved'}.`,
          ),
        );
      },
    });
  }

  protected deleteSupplier(supplier: Supplier): void {
    if (this.isBusy()) return;
    const confirmed = window.confirm(
      `Delete ${supplier.name}? Suppliers with purchase history cannot be deleted. Purchase records and items will be preserved.`,
    );
    if (!confirmed) return;

    this.pendingDeleteId.set(supplier.id);
    this.operationError.set(null);
    this.successMessage.set(null);
    this.supplierApi
      .deleteSupplier(supplier.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.pendingDeleteId.set(null);
          this.successMessage.set(`${supplier.name} was deleted successfully.`);
          this.loadSuppliers();
        },
        error: (error: unknown) => {
          console.error('Failed to delete supplier.', error);
          this.pendingDeleteId.set(null);
          this.operationError.set(
            this.getApiErrorMessage(error, 'The supplier could not be deleted.'),
          );
        },
      });
  }

  protected isBusy(): boolean {
    return this.isSaving() || this.pendingDeleteId() !== null;
  }

  private getApiErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'Could not reach the backend. Check that it is running and try again.';
      }
      const message = error.error?.message;
      if (typeof message === 'string' && message.trim()) return message;
      if (Array.isArray(message) && message.every((entry) => typeof entry === 'string')) {
        return message.join(' ');
      }
    }
    return `${fallback} Please try again.`;
  }
}
