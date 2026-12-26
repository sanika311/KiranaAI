import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { WritableSignal } from '@angular/core';
import { of, Subject, throwError } from 'rxjs';
import { SupplierApiService } from './supplier-api.service';
import { Supplier } from './supplier.model';
import { SuppliersPage } from './suppliers';

const suppliers: Supplier[] = [
  {
    id: 1,
    name: 'Shree Ganesh Traders',
    phone: '9876543210',
    address: 'Main Market',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

interface SuppliersPageTestApi {
  suppliers: WritableSignal<Supplier[]>;
  formName: WritableSignal<string>;
  formPhone: WritableSignal<string>;
  formAddress: WritableSignal<string>;
  submitError: WritableSignal<string | null>;
  operationError: WritableSignal<string | null>;
  successMessage: WritableSignal<string | null>;
  openAddForm(): void;
  editSupplier(supplier: Supplier): void;
  saveSupplier(): void;
  deleteSupplier(supplier: Supplier): void;
  loadSuppliers(): void;
}

describe('SuppliersPage', () => {
  let supplierApi: {
    getSuppliers: ReturnType<typeof vi.fn>;
    createSupplier: ReturnType<typeof vi.fn>;
    updateSupplier: ReturnType<typeof vi.fn>;
    deleteSupplier: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    supplierApi = {
      getSuppliers: vi.fn(() => of(suppliers)),
      createSupplier: vi.fn(),
      updateSupplier: vi.fn(),
      deleteSupplier: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [SuppliersPage],
      providers: [{ provide: SupplierApiService, useValue: supplierApi }],
    }).compileComponents();
  });

  afterEach(() => vi.restoreAllMocks());

  function createPage() {
    const fixture = TestBed.createComponent(SuppliersPage);
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance as unknown as SuppliersPageTestApi,
    };
  }

  it('displays supplier contact details returned by the API', () => {
    const { fixture } = createPage();

    expect(supplierApi.getSuppliers).toHaveBeenCalledOnce();
    expect(fixture.nativeElement.textContent).toContain('Shree Ganesh Traders');
    expect(fixture.nativeElement.textContent).toContain('9876543210');
    expect(fixture.nativeElement.textContent).toContain('Main Market');
  });

  it('adds a supplier with trimmed optional fields and refreshes the directory', () => {
    const added: Supplier = {
      ...suppliers[0],
      id: 2,
      name: 'New Supplier',
      phone: null,
      address: null,
    };
    supplierApi.createSupplier.mockReturnValue(of(added));
    supplierApi.getSuppliers
      .mockReturnValueOnce(of(suppliers))
      .mockReturnValueOnce(of([...suppliers, added]));
    const { fixture, component } = createPage();

    component.openAddForm();
    component.formName.set('  New Supplier  ');
    component.formPhone.set('   ');
    component.formAddress.set('');
    component.saveSupplier();
    fixture.detectChanges();

    expect(supplierApi.createSupplier).toHaveBeenCalledWith({
      name: 'New Supplier',
      phone: null,
      address: null,
    });
    expect(supplierApi.getSuppliers).toHaveBeenCalledTimes(2);
    expect(component.suppliers().map((supplier) => supplier.name)).toContain('New Supplier');
    expect(component.successMessage()).toContain('added successfully');
  });

  it('prefills the edit form and saves changes through the update endpoint', () => {
    const edited = { ...suppliers[0], name: 'Ganesh Wholesale' };
    supplierApi.updateSupplier.mockReturnValue(of(edited));
    supplierApi.getSuppliers
      .mockReturnValueOnce(of(suppliers))
      .mockReturnValueOnce(of([edited]));
    const { fixture, component } = createPage();

    component.editSupplier(suppliers[0]);
    expect(component.formName()).toBe(suppliers[0].name);
    expect(component.formPhone()).toBe(suppliers[0].phone);
    expect(component.formAddress()).toBe(suppliers[0].address);
    component.formName.set('Ganesh Wholesale');
    component.saveSupplier();
    fixture.detectChanges();

    expect(supplierApi.updateSupplier).toHaveBeenCalledWith(1, {
      name: 'Ganesh Wholesale',
      phone: '9876543210',
      address: 'Main Market',
    });
    expect(supplierApi.getSuppliers).toHaveBeenCalledTimes(2);
    expect(component.suppliers()[0].name).toBe('Ganesh Wholesale');
    expect(component.successMessage()).toContain('updated successfully');
  });

  it('rejects an empty name before calling the API', () => {
    const { component } = createPage();
    component.openAddForm();
    component.formName.set('   ');

    component.saveSupplier();

    expect(supplierApi.createSupplier).not.toHaveBeenCalled();
    expect(component.submitError()).toBe('Supplier name is required.');
  });

  it('shows backend validation and duplicate-phone errors in the form', () => {
    supplierApi.createSupplier.mockReturnValue(
      throwError(() => new HttpErrorResponse({
        status: 409,
        error: { message: 'A supplier with this phone number already exists.' },
      })),
    );
    const { component } = createPage();
    component.openAddForm();
    component.formName.set('New supplier');
    component.formPhone.set('9876543210');

    component.saveSupplier();

    expect(component.submitError()).toBe('A supplier with this phone number already exists.');
  });

  it('requires confirmation before deletion and refreshes after success', () => {
    const remaining = suppliers.filter((supplier) => supplier.id !== 1);
    supplierApi.deleteSupplier.mockReturnValue(of({ id: 1, name: suppliers[0].name }));
    supplierApi.getSuppliers
      .mockReturnValueOnce(of(suppliers))
      .mockReturnValueOnce(of(remaining));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const { fixture, component } = createPage();

    component.deleteSupplier(suppliers[0]);
    expect(supplierApi.deleteSupplier).not.toHaveBeenCalled();

    component.deleteSupplier(suppliers[0]);
    fixture.detectChanges();

    expect(confirm).toHaveBeenCalledTimes(2);
    expect(supplierApi.deleteSupplier).toHaveBeenCalledWith(1);
    expect(supplierApi.getSuppliers).toHaveBeenCalledTimes(2);
    expect(component.suppliers()).toEqual([]);
    expect(component.successMessage()).toContain('deleted successfully');
  });

  it('keeps a supplier and displays the backend restriction when purchase history exists', () => {
    supplierApi.deleteSupplier.mockReturnValue(
      throwError(() => new HttpErrorResponse({
        status: 409,
        error: { message: 'This supplier has purchase history and cannot be deleted.' },
      })),
    );
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { fixture, component } = createPage();

    component.deleteSupplier(suppliers[0]);
    fixture.detectChanges();

    expect(component.suppliers()).toEqual(suppliers);
    expect(component.operationError()).toBe(
      'This supplier has purchase history and cannot be deleted.',
    );
    expect(fixture.nativeElement.textContent).toContain(
      'This supplier has purchase history and cannot be deleted.',
    );
  });

  it('shows loading, empty, and retryable API error states', () => {
    const response = new Subject<Supplier[]>();
    supplierApi.getSuppliers.mockReturnValue(response.asObservable());
    const { fixture, component } = createPage();

    expect(fixture.nativeElement.textContent).toContain('Fetching supplier records');
    response.error(new HttpErrorResponse({ status: 0 }));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Could not reach the backend');

    supplierApi.getSuppliers.mockReturnValue(of([]));
    component.loadSuppliers();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No suppliers found');
  });
});
