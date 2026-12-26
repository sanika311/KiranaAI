export type ReportsPeriod = '7d' | '30d' | '12m';

export interface ReportsInventorySummary {
  totalActiveProducts: number;
  totalLowStockProducts: number;
  totalOutOfStockProducts: number;
  totalInventoryValue: string;
}

export interface ReportsSummary {
  period: ReportsPeriod;
  periodStart: string;
  periodEndExclusive: string;
  salesTotal: string;
  salesTransactionCount: number;
  salesGrowthPercent: string | null;
  averageOrderValue: string;
  grossProfit: string;
  profitDataIncomplete: boolean;
  missingCostSnapshotItemCount: number;
  inventory: ReportsInventorySummary;
  pendingCustomerUdhar: string;
}
