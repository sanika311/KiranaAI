import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { Product, ProductInput } from './product.model';
import { ProductApiService } from './product-api.service';
import { ProductFormDialog } from './product-form-dialog';
import { Products } from './products';

const productFixtures: Product[] = [
  {
    id: 1001,
    isActive: true,
    name: 'Aashirvaad Atta 5kg',
    category: 'Staples',
    sku: 'ATT-5KG',
    costPrice: 210,
    sellingPrice: 230,
    stockQuantity: 48,
    minimumStockLevel: 10,
    unit: 'Pack',
  },
  {
    id: 1002,
    isActive: true,
    name: 'Fortune Sunflower Oil 1L',
    category: 'Staples',
    sku: 'FOR-SFO-1L',
    costPrice: 125,
    sellingPrice: 150,
    stockQuantity: 20,
    minimumStockLevel: 8,
    unit: 'Pack',
  },
  {
    id: 1003,
    isActive: true,
    name: 'Low Stock Biscuit',
    category: 'Snacks',
    sku: 'LOW-BISC',
    costPrice: 10,
    sellingPrice: 15,
    stockQuantity: 5,
    minimumStockLevel: 10,
    unit: 'Pack',
  },
  {
    id: 1004,
    isActive: true,
    name: 'Out of Stock Soap',
    category: 'Personal Care',
    sku: 'OUT-SOAP',
    costPrice: 20,
    sellingPrice: 25,
    stockQuantity: 0,
    minimumStockLevel: 5,
    unit: 'Piece',
  },
];

describe('Products', () => {
  const productApi = {
    getProducts: vi.fn(),
    createProduct: vi.fn(),
    updateProduct: vi.fn(),
    deactivateProduct: vi.fn(),
    reactivateProduct: vi.fn(),
    deleteProduct: vi.fn(),
  };
  const dialog = { open: vi.fn() };
  const snackBar = { open: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    productApi.getProducts.mockReturnValue(of(productFixtures));
    productApi.deleteProduct.mockReturnValue(of(productFixtures[0]));
    dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

    const testingModule = TestBed.configureTestingModule({
      imports: [Products],
      providers: [
        { provide: MatDialog, useValue: dialog },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: ProductApiService, useValue: productApi },
        provideRouter([]),
      ],
    });
    testingModule.overrideProvider(MatDialog, { useValue: dialog });
    await testingModule.compileComponents();
  });

  function createPage() {
    const fixture = TestBed.createComponent(Products);
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance as unknown as {
        searchText: string;
        categoryFilter: string;
        stockFilter: string;
        products: { (): Product[] };
        filteredProducts: { (): Product[] };
        applyFilters(): void;
        openProductForm(product?: Product): void;
        deleteProduct(product: Product): void;
      },
    };
  }

  it('searches loaded products by name or SKU', () => {
    const { component } = createPage();

    component.searchText = 'ATT';
    component.applyFilters();
    expect(component.filteredProducts().map((product) => product.sku)).toEqual(['ATT-5KG']);

    component.searchText = 'Fortune';
    component.applyFilters();
    expect(component.filteredProducts().map((product) => product.name)).toEqual([
      'Fortune Sunflower Oil 1L',
    ]);
  });

  it('filters explicit low-stock and out-of-stock products', () => {
    const { component } = createPage();

    component.stockFilter = 'Low';
    component.applyFilters();
    expect(component.filteredProducts().map((product) => product.id)).toEqual([1003]);
    expect(component.filteredProducts().every(
      (product) => product.stockQuantity > 0 && product.stockQuantity <= product.minimumStockLevel,
    )).toBe(true);

    component.stockFilter = 'Out';
    component.applyFilters();
    expect(component.filteredProducts().map((product) => product.id)).toEqual([1004]);
    expect(component.filteredProducts().every((product) => product.stockQuantity === 0)).toBe(true);
  });

  it('opens add and edit dialogs, then refreshes products after each save', () => {
    const addedProduct: Product = {
      ...productFixtures[0],
      id: 1005,
      name: 'Test Biscuit',
      sku: 'TEST-BISC',
    };
    const editedProduct: Product = { ...addedProduct, name: 'Edited Biscuit' };
    productApi.getProducts
      .mockReturnValueOnce(of(productFixtures))
      .mockReturnValueOnce(of([...productFixtures, addedProduct]))
      .mockReturnValueOnce(of([...productFixtures, editedProduct]));
    dialog.open
      .mockReturnValueOnce({ afterClosed: () => of(addedProduct) })
      .mockReturnValueOnce({ afterClosed: () => of(editedProduct) });

    const { component } = createPage();
    component.openProductForm();

    expect(dialog.open).toHaveBeenNthCalledWith(
      1,
      ProductFormDialog,
      expect.objectContaining({
        data: expect.objectContaining({ nextId: 1005 }),
      }),
    );
    expect(component.products().some((product) => product.name === 'Test Biscuit')).toBe(true);

    component.openProductForm(addedProduct);

    expect(dialog.open).toHaveBeenNthCalledWith(
      2,
      ProductFormDialog,
      expect.objectContaining({
        data: expect.objectContaining({ product: addedProduct }),
      }),
    );
    expect(productApi.getProducts).toHaveBeenCalledTimes(3);
    expect(component.products().find((product) => product.id === addedProduct.id)?.name).toBe(
      'Edited Biscuit',
    );
  });

  it('deletes only after confirmation and refreshes the loaded product list', () => {
    const remainingProducts = productFixtures.filter((product) => product.id !== 1001);
    productApi.getProducts
      .mockReturnValueOnce(of(productFixtures))
      .mockReturnValueOnce(of(remainingProducts));
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);

    const { component } = createPage();
    component.deleteProduct(productFixtures[0]);
    expect(productApi.deleteProduct).not.toHaveBeenCalled();
    expect(component.products()).toHaveLength(productFixtures.length);

    component.deleteProduct(productFixtures[0]);

    expect(productApi.deleteProduct).toHaveBeenCalledWith(productFixtures[0].id);
    expect(productApi.getProducts).toHaveBeenCalledTimes(2);
    expect(component.products().some((product) => product.id === productFixtures[0].id)).toBe(false);
  });
});

describe('ProductFormDialog', () => {
  it('creates a product through ProductApiService and closes with the saved product', async () => {
    const savedProduct: Product = { ...productFixtures[0], id: 1010, name: 'New Biscuit' };
    const productApi = {
      createProduct: vi.fn(() => of(savedProduct)),
      updateProduct: vi.fn(),
    };
    const dialogRef = { close: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [ProductFormDialog],
      providers: [
        { provide: ProductApiService, useValue: productApi },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { nextId: 1010 } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ProductFormDialog);
    const component = fixture.componentInstance;
    component.form.setValue({
      name: ' New Biscuit ',
      sku: 'new-bisc',
      category: 'Snacks',
      unit: 'Pack',
      costPrice: 10,
      sellingPrice: 15,
      stockQuantity: 20,
      minimumStockLevel: 5,
    });

    component.submit();

    const expectedInput: ProductInput = {
      name: 'New Biscuit',
      sku: 'NEW-BISC',
      category: 'Snacks',
      unit: 'Pack',
      costPrice: 10,
      sellingPrice: 15,
      stockQuantity: 20,
      minimumStockLevel: 5,
    };
    expect(productApi.createProduct).toHaveBeenCalledWith(expectedInput);
    expect(dialogRef.close).toHaveBeenCalledWith(savedProduct);
  });

  it('updates an existing product without sending unchanged stock quantity', async () => {
    const existingProduct = productFixtures[0];
    const savedProduct: Product = { ...existingProduct, name: 'Updated Atta' };
    const productApi = {
      createProduct: vi.fn(),
      updateProduct: vi.fn(() => of(savedProduct)),
    };
    const dialogRef = { close: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [ProductFormDialog],
      providers: [
        { provide: ProductApiService, useValue: productApi },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { product: existingProduct, nextId: 1010 } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ProductFormDialog);
    const component = fixture.componentInstance;
    component.form.setValue({
      name: 'Updated Atta',
      sku: existingProduct.sku,
      category: existingProduct.category,
      unit: existingProduct.unit,
      costPrice: existingProduct.costPrice,
      sellingPrice: existingProduct.sellingPrice,
      stockQuantity: existingProduct.stockQuantity,
      minimumStockLevel: existingProduct.minimumStockLevel,
    });

    component.submit();

    expect(productApi.updateProduct).toHaveBeenCalledWith(existingProduct.id, {
      name: 'Updated Atta',
      sku: existingProduct.sku,
      category: existingProduct.category,
      unit: existingProduct.unit,
      costPrice: existingProduct.costPrice,
      sellingPrice: existingProduct.sellingPrice,
      minimumStockLevel: existingProduct.minimumStockLevel,
    });
    expect(dialogRef.close).toHaveBeenCalledWith(savedProduct);
  });

  it('sends stock quantity when it is intentionally changed while editing', async () => {
    const existingProduct = productFixtures[0];
    const savedProduct: Product = { ...existingProduct, stockQuantity: 30 };
    const productApi = {
      createProduct: vi.fn(),
      updateProduct: vi.fn(() => of(savedProduct)),
    };
    const dialogRef = { close: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [ProductFormDialog],
      providers: [
        { provide: ProductApiService, useValue: productApi },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { product: existingProduct, nextId: 1010 } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ProductFormDialog);
    const component = fixture.componentInstance;
    component.form.setValue({
      name: existingProduct.name,
      sku: existingProduct.sku,
      category: existingProduct.category,
      unit: existingProduct.unit,
      costPrice: existingProduct.costPrice,
      sellingPrice: existingProduct.sellingPrice,
      stockQuantity: 30,
      minimumStockLevel: existingProduct.minimumStockLevel,
    });

    component.submit();

    expect(productApi.updateProduct).toHaveBeenCalledWith(existingProduct.id, {
      name: existingProduct.name,
      sku: existingProduct.sku,
      category: existingProduct.category,
      unit: existingProduct.unit,
      costPrice: existingProduct.costPrice,
      sellingPrice: existingProduct.sellingPrice,
      stockQuantity: 30,
      minimumStockLevel: existingProduct.minimumStockLevel,
    });
    expect(dialogRef.close).toHaveBeenCalledWith(savedProduct);
  });
});
