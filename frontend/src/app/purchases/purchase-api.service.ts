import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { Purchase, PurchaseInput } from './purchase.model';

type ApiPurchaseItem = Omit<Purchase['items'][number], 'unitCost' | 'lineTotal'> & {
  unitCost: number | string;
  lineTotal: number | string;
};

type ApiPurchase = Omit<
  Purchase,
  'totalAmount' | 'amountPaid' | 'pendingAmount' | 'items'
> & {
  totalAmount: number | string;
  amountPaid: number | string;
  pendingAmount: number | string;
  items: ApiPurchaseItem[];
};

@Injectable({ providedIn: 'root' })
export class PurchaseApiService {
  private readonly http = inject(HttpClient);
  private readonly purchasesUrl = 'http://localhost:3000/purchases';

  getPurchases(): Observable<Purchase[]> {
    return this.http
      .get<ApiPurchase[]>(this.purchasesUrl)
      .pipe(map((purchases) => purchases.map((purchase) => this.normalizePurchase(purchase))));
  }

  getPurchase(id: number): Observable<Purchase> {
    return this.http
      .get<ApiPurchase>(`${this.purchasesUrl}/${id}`)
      .pipe(map((purchase) => this.normalizePurchase(purchase)));
  }

  createPurchase(purchase: PurchaseInput, idempotencyKey: string): Observable<Purchase> {
    return this.http
      .post<ApiPurchase>(this.purchasesUrl, purchase, {
        headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }),
      })
      .pipe(map((savedPurchase) => this.normalizePurchase(savedPurchase)));
  }

  private normalizePurchase(purchase: ApiPurchase): Purchase {
    const totalAmount = Number(purchase.totalAmount);
    const amountPaid = Number(purchase.amountPaid);
    const pendingAmount = Number(purchase.pendingAmount);
    const items = purchase.items.map((item) => ({
      ...item,
      unitCost: Number(item.unitCost),
      lineTotal: Number(item.lineTotal),
    }));

    if (
      !Number.isFinite(totalAmount) ||
      !Number.isFinite(amountPaid) ||
      !Number.isFinite(pendingAmount) ||
      totalAmount < 0 ||
      amountPaid < 0 ||
      pendingAmount < 0 ||
      items.some((item) =>
        !Number.isFinite(item.quantity) ||
        item.quantity <= 0 ||
        !Number.isFinite(item.unitCost) ||
        item.unitCost < 0 ||
        !Number.isFinite(item.lineTotal) ||
        item.lineTotal < 0,
      )
    ) {
      throw new Error('The backend returned invalid purchase amounts.');
    }

    return { ...purchase, totalAmount, amountPaid, pendingAmount, items };
  }
}
