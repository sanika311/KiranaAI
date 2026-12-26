export interface Supplier {
  id: number;
  name: string;
  phone: string | null;
  address: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierInput {
  name: string;
  phone: string | null;
  address: string | null;
}
