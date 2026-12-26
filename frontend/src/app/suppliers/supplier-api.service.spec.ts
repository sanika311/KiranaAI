import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { SupplierApiService } from './supplier-api.service';
import { Supplier, SupplierInput } from './supplier.model';

const supplier: Supplier = {
  id: 1,
  name: 'Shree Ganesh Traders',
  phone: '9876543210',
  address: 'Main Market',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const supplierInput: SupplierInput = {
  name: supplier.name,
  phone: supplier.phone,
  address: supplier.address,
};
const supplierUrl = 'http://localhost:3000/suppliers';

describe('SupplierApiService', () => {
  let api: SupplierApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(SupplierApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uses the existing GET, POST, PUT, and DELETE supplier endpoints', () => {
    api.getSuppliers().subscribe();
    const listRequest = http.expectOne(supplierUrl);
    expect(listRequest.request.method).toBe('GET');
    listRequest.flush([supplier]);

    api.createSupplier(supplierInput).subscribe();
    const createRequest = http.expectOne(supplierUrl);
    expect(createRequest.request.method).toBe('POST');
    expect(createRequest.request.body).toEqual(supplierInput);
    createRequest.flush(supplier);

    api.updateSupplier(supplier.id, supplierInput).subscribe();
    const updateRequest = http.expectOne(`${supplierUrl}/${supplier.id}`);
    expect(updateRequest.request.method).toBe('PUT');
    expect(updateRequest.request.body).toEqual(supplierInput);
    updateRequest.flush(supplier);

    api.deleteSupplier(supplier.id).subscribe();
    const deleteRequest = http.expectOne(`${supplierUrl}/${supplier.id}`);
    expect(deleteRequest.request.method).toBe('DELETE');
    deleteRequest.flush({ id: supplier.id, name: supplier.name });
  });
});
