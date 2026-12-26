import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import {
  InventoryProductStock,
  InventorySummary,
  InventoryTransaction,
  InventoryTransactionFilters,
} from './inventory.model';

type ApiInventorySummary = Omit<InventorySummary, 'totalInventoryValue'> & {
  totalInventoryValue: number | string;
};

type ApiInventoryProductStock = Omit<
  InventoryProductStock,
  'costPrice' | 'sellingPrice' | 'estimatedInventoryValue'
> & {
  costPrice: number | string;
  sellingPrice: number | string;
  estimatedInventoryValue: number | string;
};

@Injectable({ providedIn: 'root' })
export class InventoryApiService {
  private readonly http = inject(HttpClient);
  private readonly inventoryUrl = 'http://localhost:3000/inventory';

  getSummary(): Observable<InventorySummary> {
    return this.http.get<ApiInventorySummary>(`${this.inventoryUrl}/summary`).pipe(
      map((summary) => {
        const totalInventoryValue = Number(summary.totalInventoryValue);
        if (
          !Number.isInteger(summary.totalActiveProducts) ||
          !Number.isInteger(summary.totalLowStockProducts) ||
          !Number.isInteger(summary.totalOutOfStockProducts) ||
          !Number.isFinite(totalInventoryValue) ||
          totalInventoryValue < 0
        ) {
          throw new Error('The backend returned an invalid inventory summary.');
        }
        return { ...summary, totalInventoryValue };
      }),
    );
  }

  getTransactions(filters: InventoryTransactionFilters = {}): Observable<InventoryTransaction[]> {
    let params = new HttpParams();
    if (filters.productId !== undefined) params = params.set('productId', filters.productId);
    if (filters.transactionType) params = params.set('transactionType', filters.transactionType);
    if (filters.startDate) params = params.set('startDate', filters.startDate);
    if (filters.endDate) params = params.set('endDate', filters.endDate);

    return this.http
      .get<InventoryTransaction[]>(`${this.inventoryUrl}/transactions`, { params })
      .pipe(map((transactions) => transactions.map((transaction) => this.normalizeTransaction(transaction))));
  }

  getProductStock(id: number): Observable<InventoryProductStock> {
    return this.http
      .get<ApiInventoryProductStock>(`${this.inventoryUrl}/products/${id}`)
      .pipe(map((product) => this.normalizeProductStock(product)));
  }

  private normalizeTransaction(transaction: InventoryTransaction): InventoryTransaction {
    if (!Number.isFinite(transaction.quantity) || transaction.quantity < 0) {
      throw new Error('The backend returned an invalid inventory transaction quantity.');
    }
    return transaction;
  }

  private normalizeProductStock(product: ApiInventoryProductStock): InventoryProductStock {
    const costPrice = Number(product.costPrice);
    const sellingPrice = Number(product.sellingPrice);
    const estimatedInventoryValue = Number(product.estimatedInventoryValue);
    if (
      !Number.isFinite(product.stockQuantity) ||
      !Number.isFinite(product.minimumStockLevel) ||
      !Number.isFinite(costPrice) ||
      !Number.isFinite(sellingPrice) ||
      !Number.isFinite(estimatedInventoryValue)
    ) {
      throw new Error('The backend returned invalid product stock details.');
    }
    return { ...product, costPrice, sellingPrice, estimatedInventoryValue };
  }
}
