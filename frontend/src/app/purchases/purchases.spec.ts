import { TestBed } from '@angular/core/testing';
import { WritableSignal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of, Subject, throwError } from 'rxjs';
import { ProductApiService } from '../products/product-api.service';
import { SupplierApiService } from '../suppliers/supplier-api.service';
import { PurchaseApiService } from './purchase-api.service';
import { PurchasesPage } from './purchases';

interface DraftRow {
  productId: number | null;
  quantity: number | null;
  unitCost: number | null;
}

interface PurchasesPageTestApi {
  draftItems: WritableSignal<DraftRow[]>;
  submitError: WritableSignal<string | null>;
  addItem(): void;
  maxPurchaseItems: number;
  isProductSelectedByAnotherRow(productId: number, rowIndex: number): boolean;
  setItemProduct(index: number, productId: number | null): void;
}

describe('PurchasesPage duplicate product selection', () => {
  let purchaseApi: { getPurchases: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    purchaseApi = { getPurchases: vi.fn(() => of([])) };
    await TestBed.configureTestingModule({
      imports: [PurchasesPage],
      providers: [
        {
          provide: PurchaseApiService,
          useValue: purchaseApi,
        },
        {
          provide: SupplierApiService,
          useValue: { getSuppliers: vi.fn(() => of([])) },
        },
        {
          provide: ProductApiService,
          useValue: { getProducts: vi.fn(() => of([])) },
        },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();
  });

  function getComponent(): PurchasesPageTestApi {
    return TestBed.createComponent(PurchasesPage).componentInstance as unknown as PurchasesPageTestApi;
  }

  it('marks a product selected in another row as unavailable', () => {
    const component = getComponent();
    component.draftItems.set([
      { productId: 7, quantity: 1, unitCost: 2 },
      { productId: null, quantity: null, unitCost: null },
    ]);

    expect(component.isProductSelectedByAnotherRow(7, 1)).toBe(true);
    expect(component.isProductSelectedByAnotherRow(7, 0)).toBe(false);
    expect(component.isProductSelectedByAnotherRow(8, 1)).toBe(false);
  });

  it('rejects a duplicate product selection with a clear message', () => {
    const component = getComponent();
    component.draftItems.set([
      { productId: 7, quantity: 1, unitCost: 2 },
      { productId: null, quantity: null, unitCost: null },
    ]);

    component.setItemProduct(1, 7);

    expect(component.draftItems()[1].productId).toBeNull();
    expect(component.submitError()).toBe('Each product can only be added once per purchase.');
  });

  it('does not allow adding more than 100 purchase rows', () => {
    const component = getComponent();
    component.draftItems.set(
      Array.from({ length: component.maxPurchaseItems }, () => ({
        productId: null,
        quantity: null,
        unitCost: null,
      })),
    );

    component.addItem();

    expect(component.draftItems()).toHaveLength(100);
    expect(component.submitError()).toBe('A purchase can contain at most 100 product rows.');
  });

  it('shows a loading placeholder for purchase summary cards', () => {
    const pendingPurchases = new Subject<[]>();
    purchaseApi.getPurchases.mockReturnValue(pendingPurchases.asObservable());
    const fixture = TestBed.createComponent(PurchasesPage);

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('…');
    pendingPurchases.complete();
  });

  it('shows unavailable summary values and retry on history load failure', () => {
    purchaseApi.getPurchases.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 0 })),
    );
    const fixture = TestBed.createComponent(PurchasesPage);

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Purchase summary is unavailable.');
    expect(fixture.nativeElement.textContent).toContain('—');
  });
});
