import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Product } from '../products/product.model';
import { ProductApiService } from '../products/product-api.service';
import { InventoryApiService } from './inventory-api.service';
import { InventoryPage } from './inventory';

describe('InventoryPage', () => {
  it('displays transaction timestamps in Asia/Kolkata', async () => {
    const product: Product = {
      id: 1,
      isActive: true,
      name: 'Test Product',
      category: 'Grocery',
      sku: 'TEST-1',
      costPrice: 10,
      sellingPrice: 15,
      stockQuantity: 5,
      minimumStockLevel: 2,
      unit: 'Piece',
    };
    const inventoryApi = {
      getSummary: vi.fn(() =>
        of({
          totalActiveProducts: 1,
          totalLowStockProducts: 0,
          totalOutOfStockProducts: 0,
          totalInventoryValue: 50,
        }),
      ),
      getTransactions: vi.fn(() =>
        of([
          {
            id: 1,
            productId: product.id,
            productName: product.name,
            type: 'PURCHASE_IN' as const,
            quantity: 1,
            note: null,
            createdAt: '2026-12-20T18:30:00.000Z',
            saleId: null,
            purchaseId: 1,
          },
        ]),
      ),
      getProductStock: vi.fn(() =>
        of({
          id: product.id,
          name: product.name,
          sku: product.sku,
          stockQuantity: product.stockQuantity,
          minimumStockLevel: product.minimumStockLevel,
          unit: product.unit,
          costPrice: product.costPrice,
          sellingPrice: product.sellingPrice,
          estimatedInventoryValue: product.costPrice * product.stockQuantity,
        }),
      ),
    };
    const productApi = {
      getProducts: vi.fn((status: 'active' | 'inactive') =>
        of(status === 'active' ? [product] : []),
      ),
    };

    await TestBed.configureTestingModule({
      imports: [InventoryPage],
      providers: [
        { provide: InventoryApiService, useValue: inventoryApi },
        { provide: ProductApiService, useValue: productApi },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(InventoryPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const renderedText = fixture.nativeElement.textContent.replace(/[\u00a0\u202f]/g, ' ');
    expect(renderedText).toContain('Dec 21, 2026, 12:00:00 AM');
  });
});
