export interface DashboardRecentSale {
  id: number;
  saleDate: string;
  totalAmount: string;
  amountPaid: string;
  pendingAmount: string;
  customerName: string;
}

export interface DashboardTopSellingProduct {
  productId: number;
  productName: string;
  totalQuantitySold: string;
  revenue: string;
}

export interface DashboardInventorySummary {
  totalActiveProducts: number;
  totalLowStockProducts: number;
  totalOutOfStockProducts: number;
  totalInventoryValue: string;
}

export interface DashboardSummary {
  todayTotalSales: string;
  todayGrossProfit: string;
  profitDataIncomplete: boolean;
  missingCostSnapshotItemCount: number;
  inventory: DashboardInventorySummary;
  pendingCustomerUdhar: string;
  recentSales: DashboardRecentSale[];
  topSellingProducts: DashboardTopSellingProduct[];
}
