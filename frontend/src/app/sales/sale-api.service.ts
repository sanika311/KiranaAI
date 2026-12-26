import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { Sale, SaleInput } from './sale.model';

type ApiSaleItem = Omit<Sale['items'][number], 'unitPrice' | 'lineTotal'> & {
  unitPrice: number | string;
  lineTotal: number | string;
};

type ApiSale = Omit<Sale, 'totalAmount' | 'amountPaid' | 'pendingAmount' | 'items'> & {
  totalAmount: number | string;
  amountPaid: number | string;
  pendingAmount: number | string;
  items: ApiSaleItem[];
};

@Injectable({ providedIn: 'root' })
export class SaleApiService {
  private readonly http = inject(HttpClient);
  private readonly salesUrl = 'http://localhost:3000/sales';

  getSales(): Observable<Sale[]> {
    return this.http
      .get<ApiSale[]>(this.salesUrl)
      .pipe(map((sales) => sales.map((sale) => this.normalizeSale(sale))));
  }

  getSale(id: number): Observable<Sale> {
    return this.http
      .get<ApiSale>(`${this.salesUrl}/${id}`)
      .pipe(map((sale) => this.normalizeSale(sale)));
  }

  createSale(sale: SaleInput): Observable<Sale> {
    return this.http
      .post<ApiSale>(this.salesUrl, sale)
      .pipe(map((createdSale) => this.normalizeSale(createdSale)));
  }

  private normalizeSale(sale: ApiSale): Sale {
    const totalAmount = Number(sale.totalAmount);
    const amountPaid = Number(sale.amountPaid);
    const pendingAmount = Number(sale.pendingAmount);
    const items = sale.items.map((item) => ({
      ...item,
      unitPrice: Number(item.unitPrice),
      lineTotal: Number(item.lineTotal),
    }));

    if (
      !Number.isFinite(totalAmount) ||
      !Number.isFinite(amountPaid) ||
      !Number.isFinite(pendingAmount) ||
      items.some((item) =>
        !Number.isFinite(item.quantity) ||
        !Number.isFinite(item.unitPrice) ||
        !Number.isFinite(item.lineTotal),
      )
    ) {
      throw new Error('The backend returned invalid sale amounts.');
    }

    return { ...sale, totalAmount, amountPaid, pendingAmount, items };
  }
}
