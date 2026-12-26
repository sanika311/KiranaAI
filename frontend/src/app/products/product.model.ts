export interface Product {
  id: number;
  isActive: boolean;
  name: string;
  category: string;
  sku: string;
  costPrice: number;
  sellingPrice: number;
  stockQuantity: number;
  minimumStockLevel: number;
  unit: string;
}

export type ProductInput = Omit<Product, 'id' | 'isActive'>;
export type ProductUpdateInput = Omit<ProductInput, 'stockQuantity'> & {
  stockQuantity?: number;
};
export type ProductListStatus = 'active' | 'inactive';
