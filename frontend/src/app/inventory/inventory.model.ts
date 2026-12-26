export type InventoryTransactionType =
  | 'PURCHASE_IN'
  | 'SALE_OUT'
  | 'ADJUSTMENT_IN'
  | 'ADJUSTMENT_OUT';

export interface InventorySummary {
  totalActiveProducts: number;
  totalLowStockProducts: number;
  totalOutOfStockProducts: number;
  totalInventoryValue: number;
}

export interface InventoryTransaction {
  id: number;
  productId: number;
  productName: string;
  type: InventoryTransactionType;
  quantity: number;
  note: string | null;
  createdAt: string;
  saleId: number | null;
  purchaseId: number | null;
}

export interface InventoryTransactionFilters {
  productId?: number;
  transactionType?: InventoryTransactionType;
  startDate?: string;
  endDate?: string;
}

export interface InventoryProductStock {
  id: number;
  name: string;
  sku: string;
  stockQuantity: number;
  minimumStockLevel: number;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  estimatedInventoryValue: number;
}
