export interface SaleItem {
  id: number;
  productId: number;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface Sale {
  id: number;
  customerId: number | null;
  customerName: string;
  saleDate: string;
  totalAmount: number;
  amountPaid: number;
  pendingAmount: number;
  items: SaleItem[];
}

export interface SaleInput {
  customerId: number | null;
  amountPaid: number;
  items: Array<{
    productId: number;
    quantity: number;
  }>;
}
