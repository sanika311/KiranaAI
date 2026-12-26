export interface PurchaseSupplier {
  id: number;
  name: string;
  phone: string | null;
}

export interface PurchaseItem {
  id: number;
  productId: number;
  productName: string;
  sku: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
}

export interface Purchase {
  id: number;
  supplierId: number;
  supplier: PurchaseSupplier;
  purchaseDate: string;
  totalAmount: number;
  amountPaid: number;
  pendingAmount: number;
  items: PurchaseItem[];
}

export interface PurchaseInput {
  supplierId: number;
  purchaseDate: string;
  amountPaid: number;
  items: Array<{
    productId: number;
    quantity: number;
    unitCost: number;
  }>;
}
