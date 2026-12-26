export interface Customer {
  id: number;
  name: string;
  phone: string | null;
  address: string | null;
  outstandingBalance: number;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerInput {
  name: string;
  phone: string | null;
  address: string | null;
}
