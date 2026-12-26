import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { Customer, CustomerInput } from './customer.model';

type ApiCustomer = Omit<Customer, 'outstandingBalance'> & {
  outstandingBalance: number | string;
};

@Injectable({ providedIn: 'root' })
export class CustomerApiService {
  private readonly http = inject(HttpClient);
  private readonly customersUrl = 'http://localhost:3000/customers';

  getCustomers(search?: string): Observable<Customer[]> {
    let params = new HttpParams();
    const query = search?.trim();
    if (query) params = params.set('search', query);

    return this.http
      .get<ApiCustomer[]>(this.customersUrl, { params })
      .pipe(map((customers) => customers.map((customer) => this.normalizeCustomer(customer))));
  }

  getCustomer(id: number): Observable<Customer> {
    return this.http
      .get<ApiCustomer>(`${this.customersUrl}/${id}`)
      .pipe(map((customer) => this.normalizeCustomer(customer)));
  }

  createCustomer(customer: CustomerInput): Observable<Customer> {
    return this.http
      .post<ApiCustomer>(this.customersUrl, customer)
      .pipe(map((savedCustomer) => this.normalizeCustomer(savedCustomer)));
  }

  updateCustomer(id: number, customer: CustomerInput): Observable<Customer> {
    return this.http
      .put<ApiCustomer>(`${this.customersUrl}/${id}`, customer)
      .pipe(map((updatedCustomer) => this.normalizeCustomer(updatedCustomer)));
  }

  deleteCustomer(id: number): Observable<{ id: number; name: string }> {
    return this.http.delete<{ id: number; name: string }>(`${this.customersUrl}/${id}`);
  }

  private normalizeCustomer(customer: ApiCustomer): Customer {
    const outstandingBalance = Number(customer.outstandingBalance);
    if (!Number.isFinite(outstandingBalance) || outstandingBalance < 0) {
      throw new Error('The backend returned an invalid customer balance.');
    }

    return { ...customer, outstandingBalance };
  }
}
