import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { Product, ProductInput, ProductListStatus, ProductUpdateInput } from './product.model';

type ApiProduct = Omit<Product, 'costPrice' | 'sellingPrice'> & {
  costPrice: number | string;
  sellingPrice: number | string;
};

@Injectable({ providedIn: 'root' })
export class ProductApiService {
  private readonly http = inject(HttpClient);
  private readonly productsUrl = 'http://localhost:3000/products';

  getProducts(status: ProductListStatus = 'active'): Observable<Product[]> {
    return this.http.get<ApiProduct[]>(this.productsUrl, { params: { status } }).pipe(
      map((products) => products.map((product) => this.normalizeProduct(product))),
    );
  }

  createProduct(product: ProductInput): Observable<Product> {
    return this.http
      .post<ApiProduct>(this.productsUrl, product)
      .pipe(map((savedProduct) => this.normalizeProduct(savedProduct)));
  }

  updateProduct(id: number, product: ProductUpdateInput): Observable<Product> {
    return this.http
      .put<ApiProduct>(`${this.productsUrl}/${id}`, product)
      .pipe(map((updatedProduct) => this.normalizeProduct(updatedProduct)));
  }

  deactivateProduct(id: number): Observable<Product> {
    return this.http
      .patch<ApiProduct>(`${this.productsUrl}/${id}/deactivate`, {})
      .pipe(map((updatedProduct) => this.normalizeProduct(updatedProduct)));
  }

  reactivateProduct(id: number): Observable<Product> {
    return this.http
      .patch<ApiProduct>(`${this.productsUrl}/${id}/reactivate`, {})
      .pipe(map((updatedProduct) => this.normalizeProduct(updatedProduct)));
  }

  deleteProduct(id: number): Observable<Product> {
    return this.http
      .delete<ApiProduct>(`${this.productsUrl}/${id}`)
      .pipe(map((deletedProduct) => this.normalizeProduct(deletedProduct)));
  }

  private normalizeProduct(product: ApiProduct): Product {
    const costPrice = Number(product.costPrice);
    const sellingPrice = Number(product.sellingPrice);

    if (!Number.isFinite(costPrice) || !Number.isFinite(sellingPrice)) {
      throw new Error('The backend returned an invalid product price.');
    }

    return { ...product, costPrice, sellingPrice };
  }
}
