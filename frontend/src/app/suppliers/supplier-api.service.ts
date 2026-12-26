import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Supplier, SupplierInput } from './supplier.model';

@Injectable({ providedIn: 'root' })
export class SupplierApiService {
  private readonly http = inject(HttpClient);
  private readonly suppliersUrl = 'http://localhost:3000/suppliers';

  getSuppliers(): Observable<Supplier[]> {
    return this.http.get<Supplier[]>(this.suppliersUrl);
  }

  createSupplier(supplier: SupplierInput): Observable<Supplier> {
    return this.http.post<Supplier>(this.suppliersUrl, supplier);
  }

  updateSupplier(id: number, supplier: SupplierInput): Observable<Supplier> {
    return this.http.put<Supplier>(`${this.suppliersUrl}/${id}`, supplier);
  }

  deleteSupplier(id: number): Observable<{ id: number; name: string }> {
    return this.http.delete<{ id: number; name: string }>(`${this.suppliersUrl}/${id}`);
  }
}
