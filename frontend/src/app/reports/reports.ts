import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { ReportsApiService } from './reports-api.service';
import { ReportsPeriod, ReportsSummary } from './reports.model';

@Component({
  selector: 'app-reports-page',
  standalone: true,
  imports: [DatePipe, DecimalPipe, FormsModule, MatButtonModule, MatCardModule, MatIconModule],
  templateUrl: './reports.html',
  styleUrl: './reports.scss',
})
export class ReportsPage implements OnInit {
  private readonly reportsApi = inject(ReportsApiService);
  private readonly destroyRef = inject(DestroyRef);
  private requestId = 0;

  protected readonly period = signal<ReportsPeriod>('30d');
  protected readonly summary = signal<ReportsSummary | null>(null);
  protected readonly isLoading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    this.loadReport();
  }

  protected setPeriod(period: ReportsPeriod): void {
    if (this.period() === period) return;
    this.period.set(period);
    this.loadReport();
  }

  protected loadReport(): void {
    const requestId = ++this.requestId;
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.summary.set(null);
    this.reportsApi
      .getSummary(this.period())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (summary) => {
          if (requestId !== this.requestId) return;
          this.summary.set(summary);
          this.isLoading.set(false);
        },
        error: (error: unknown) => {
          if (requestId !== this.requestId) return;
          console.error('Failed to load reports summary.', error);
          this.errorMessage.set(
            error instanceof HttpErrorResponse && error.status === 0
              ? 'Could not reach the backend. Check that it is running and try again.'
              : 'The reports summary could not be loaded. Please try again.',
          );
          this.isLoading.set(false);
        },
      });
  }

  protected exportReport(): void {
    const summary = this.summary();
    if (!summary || this.isLoading()) return;

    const rows: Array<[string, string, string]> = [
      ['Metric', 'Value', 'Period'],
      ['Period start (Asia/Kolkata)', summary.periodStart, summary.period],
      ['Period end exclusive (Asia/Kolkata)', summary.periodEndExclusive, summary.period],
      ['Total sales', summary.salesTotal, summary.period],
      ['Sales transactions', String(summary.salesTransactionCount), summary.period],
      ['Sales growth percent', summary.salesGrowthPercent ?? 'Unavailable', summary.period],
      ['Average order value', summary.averageOrderValue, summary.period],
      ['Gross profit', summary.grossProfit, summary.period],
      ['Profit data incomplete', String(summary.profitDataIncomplete), summary.period],
      ['Missing cost snapshot items', String(summary.missingCostSnapshotItemCount), summary.period],
      ['Active products', String(summary.inventory.totalActiveProducts), summary.period],
      ['Low stock products', String(summary.inventory.totalLowStockProducts), summary.period],
      ['Out of stock products', String(summary.inventory.totalOutOfStockProducts), summary.period],
      ['Inventory value', summary.inventory.totalInventoryValue, summary.period],
      ['Pending customer Udhar', summary.pendingCustomerUdhar, summary.period],
    ];
    const csv = rows
      .map((row) => row.map((field) => `"${field.replaceAll('"', '""')}"`).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `kiranaai-reports-${summary.period}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  protected getPeriodLabel(period: ReportsPeriod): string {
    return { '7d': 'Last 7 days', '30d': 'Last 30 days', '12m': 'Last 12 months' }[period];
  }

  protected getPeriodDescription(period: ReportsPeriod): string {
    return period === '12m'
      ? 'Trailing 12 months through today in Asia/Kolkata; growth compares the preceding equal-length period.'
      : `${this.getPeriodLabel(period)}, including today in Asia/Kolkata; growth compares the preceding ${period === '7d' ? '7' : '30'} calendar days.`;
  }

  protected endDateForDisplay(endExclusive: string): Date {
    return new Date(new Date(endExclusive).getTime() - 24 * 60 * 60 * 1000);
  }
}
