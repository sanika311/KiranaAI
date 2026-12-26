import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { ReportsPeriod, ReportsSummary } from './reports.model';

@Injectable({ providedIn: 'root' })
export class ReportsApiService {
  private readonly http = inject(HttpClient);
  private readonly reportsUrl = 'http://localhost:3000/reports/summary';

  getSummary(period: ReportsPeriod): Observable<ReportsSummary> {
    const params = new HttpParams().set('period', period);
    return this.http
      .get<ReportsSummary>(this.reportsUrl, { params })
      .pipe(map((summary) => this.validateSummary(summary, period)));
  }

  private validateSummary(summary: ReportsSummary, requestedPeriod: ReportsPeriod): ReportsSummary {
    const monetaryValues = [
      summary.salesTotal,
      summary.averageOrderValue,
      summary.grossProfit,
      summary.pendingCustomerUdhar,
      summary.inventory.totalInventoryValue,
    ];
    if (
      summary.period !== requestedPeriod ||
      !Number.isInteger(summary.salesTransactionCount) ||
      summary.salesTransactionCount < 0 ||
      !Number.isInteger(summary.missingCostSnapshotItemCount) ||
      summary.missingCostSnapshotItemCount < 0 ||
      typeof summary.profitDataIncomplete !== 'boolean' ||
      monetaryValues.some((value) => !Number.isFinite(Number(value))) ||
      (summary.salesGrowthPercent !== null &&
        !Number.isFinite(Number(summary.salesGrowthPercent))) ||
      !Number.isInteger(summary.inventory.totalActiveProducts) ||
      !Number.isInteger(summary.inventory.totalLowStockProducts) ||
      !Number.isInteger(summary.inventory.totalOutOfStockProducts)
    ) {
      throw new Error('The backend returned an invalid reports summary.');
    }

    return summary;
  }
}
