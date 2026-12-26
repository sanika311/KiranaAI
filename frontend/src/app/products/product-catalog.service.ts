import { Injectable, signal } from '@angular/core';
import { Product } from './product.model';

@Injectable({ providedIn: 'root' })
export class ProductCatalogService {
  readonly products = signal<Product[]>([
    { id: 1001, isActive: true, name: 'Aashirvaad Atta 5kg', category: 'Staples', sku: 'ATT-5KG', costPrice: 210, sellingPrice: 230, stockQuantity: 48, minimumStockLevel: 10, unit: 'Pack' },
    { id: 1002, isActive: true, name: 'Amul Gold Milk 1L', category: 'Dairy', sku: 'AMU-GLD-1L', costPrice: 58, sellingPrice: 68, stockQuantity: 42, minimumStockLevel: 15, unit: 'Pack' },
    { id: 1003, isActive: true, name: 'Tata Salt 1kg', category: 'Staples', sku: 'TAT-SLT-1K', costPrice: 24, sellingPrice: 27, stockQuantity: 36, minimumStockLevel: 12, unit: 'Pack' },
    { id: 1004, isActive: true, name: 'Amul Butter 100g', category: 'Dairy', sku: 'AMU-BTR-100', costPrice: 50, sellingPrice: 58, stockQuantity: 3, minimumStockLevel: 8, unit: 'Pack' },
    { id: 1005, isActive: true, name: 'Surf Excel 500g', category: 'Household', sku: 'SRF-XCEL-500', costPrice: 92, sellingPrice: 115, stockQuantity: 5, minimumStockLevel: 10, unit: 'Pack' },
    { id: 1006, isActive: true, name: 'Maggi Masala 70g', category: 'Snacks', sku: 'MAG-MSL-70', costPrice: 11, sellingPrice: 14, stockQuantity: 7, minimumStockLevel: 10, unit: 'Pack' },
    { id: 1007, isActive: true, name: 'Fortune Sunflower Oil 1L', category: 'Staples', sku: 'FOR-SFO-1L', costPrice: 125, sellingPrice: 150, stockQuantity: 29, minimumStockLevel: 8, unit: 'Pack' },
    { id: 1008, isActive: true, name: 'Colgate Strong Teeth 100g', category: 'Personal Care', sku: 'COL-ST-100', costPrice: 78, sellingPrice: 96, stockQuantity: 0, minimumStockLevel: 6, unit: 'Piece' },
  ]);

  add(product: Product): void {
    this.products.update((items) => [product, ...items]);
  }

  update(product: Product): void {
    this.products.update((items) => items.map((item) => item.id === product.id ? product : item));
  }

  remove(productId: number): void {
    this.products.update((items) => items.filter((item) => item.id !== productId));
  }

  adjustStock(productId: number, quantity: number): void {
    this.products.update((items) => items.map((item) =>
      item.id === productId
        ? { ...item, stockQuantity: Math.max(0, item.stockQuantity + quantity) }
        : item,
    ));
  }
}
