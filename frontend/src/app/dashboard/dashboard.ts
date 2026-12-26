import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { DashboardApiService } from './dashboard-api.service';
import { DashboardSummary } from './dashboard.model';

@Component({
  selector: 'app-dashboard',
  imports: [DatePipe, MatButtonModule, MatCardModule, MatIconModule, RouterLink],
  styleUrl: '../app.scss',
  template: `
    <main class="dashboard">
      <header class="dashboard-heading">
        <div>
          <span class="page-kicker">KiranaAI workspace</span>
          <h1>Dashboard</h1>
          <p>Live sales, inventory and customer credit summary.</p>
        </div>
        <button mat-button type="button" (click)="loadSummary()" [disabled]="isLoading()">
          <mat-icon>refresh</mat-icon>
          Refresh
        </button>
      </header>

      @if (isLoading()) {
        <section class="dashboard-state" role="status" aria-live="polite">
          <mat-icon>sync</mat-icon>
          <span>Loading dashboard summary…</span>
        </section>
      } @else if (errorMessage()) {
        <section class="dashboard-state dashboard-error" role="alert">
          <mat-icon>error_outline</mat-icon>
          <span>{{ errorMessage() }}</span>
          <button mat-button type="button" (click)="loadSummary()">Retry</button>
        </section>
      } @else if (summary(); as data) {
        @if (data.profitDataIncomplete) {
          <section class="dashboard-warning" role="alert">
            <mat-icon>warning</mat-icon>
            <div>
              <strong>Today's gross profit is incomplete</strong>
              <p>
                {{ data.missingCostSnapshotItemCount }} sale item(s) have no saved cost-at-sale snapshot.
                Those items are excluded from the profit total, so it is not a complete or fully accurate figure.
              </p>
            </div>
          </section>
        }

        <section class="summary-grid" aria-label="Dashboard summary">
          @for (card of summaryCards(); track card.label) {
            <a class="summary-card-link" [routerLink]="card.route" [attr.aria-label]="'Open ' + card.label">
              <mat-card class="summary-card">
                <div class="summary-card-head">
                  <div class="summary-icon" [class]="card.tone"><mat-icon>{{ card.icon }}</mat-icon></div>
                  <mat-icon class="more-icon">more_horiz</mat-icon>
                </div>
                <span class="summary-label">{{ card.label }}</span>
                <strong class="summary-value">{{ card.value }}</strong>
                <span class="summary-change" [class.warning]="card.warning">{{ card.detail }}</span>
              </mat-card>
            </a>
          }
        </section>

        <section class="dashboard-grid">
          <mat-card class="panel recent-panel">
            <div class="panel-header">
              <div><h2>Recent Sales</h2><p>Latest transactions</p></div>
              <a mat-button class="view-button" routerLink="/sales">View all</a>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Sale ID</th>
                    <th>Customer</th>
                    <th>Date</th>
                    <th>Total amount</th>
                    <th>Amount paid</th>
                    <th>Pending amount</th>
                  </tr>
                </thead>
                <tbody>
                  @for (sale of data.recentSales; track sale.id) {
                    <tr>
                      <td><strong>#{{ sale.id }}</strong></td>
                      <td>{{ sale.customerName }}</td>
                      <td>{{ sale.saleDate | date:'medium':'Asia/Kolkata' }}</td>
                      <td><strong>{{ formatCurrency(sale.totalAmount) }}</strong></td>
                      <td>{{ formatCurrency(sale.amountPaid) }}</td>
                      <td>{{ formatCurrency(sale.pendingAmount) }}</td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="6" class="dashboard-empty">No sales recorded yet.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </mat-card>

          <mat-card class="panel top-products-panel">
            <div class="panel-header">
              <div><h2>Top Selling Products</h2><p>This month</p></div>
              <a mat-button class="view-button" routerLink="/reports">View report</a>
            </div>
            <div class="product-list">
              @for (product of data.topSellingProducts; track product.productId; let index = $index) {
                <div class="product-row">
                  <span class="rank">{{ index + 1 }}</span>
                  <div class="product-details">
                    <strong>{{ product.productName }}</strong>
                    <span>{{ formatQuantity(product.totalQuantitySold) }} sold</span>
                  </div>
                  <strong class="revenue">{{ formatCurrency(product.revenue) }}</strong>
                </div>
              } @empty {
                <p class="dashboard-empty">No product sales recorded this month.</p>
              }
            </div>
          </mat-card>
        </section>
      }
    </main>
  `,
})
export class Dashboard implements OnInit {
  private readonly dashboardApi = inject(DashboardApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly currencyFormatter = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  private readonly quantityFormatter = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 3,
  });

  protected readonly summary = signal<DashboardSummary | null>(null);
  protected readonly isLoading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly summaryCards = computed(() => {
    const data = this.summary();
    if (!data) return [];

    return [
      {
        label: "Today's Total Sales",
        value: this.formatCurrency(data.todayTotalSales),
        detail: 'Recorded today',
        icon: 'payments',
        tone: 'green',
        route: '/sales',
        warning: false,
      },
      {
        label: data.profitDataIncomplete ? "Today's Gross Profit (Incomplete)" : "Today's Gross Profit",
        value: this.formatCurrency(data.todayGrossProfit),
        detail: data.profitDataIncomplete
          ? `${data.missingCostSnapshotItemCount} missing cost snapshot(s)`
          : 'Using saved sale-time costs',
        icon: 'trending_up',
        tone: 'blue',
        route: '/reports',
        warning: data.profitDataIncomplete,
      },
      {
        label: 'Total Active Products',
        value: String(data.inventory.totalActiveProducts),
        detail: 'Currently active',
        icon: 'category',
        tone: 'violet',
        route: '/products',
        warning: false,
      },
      {
        label: 'Low Stock Products',
        value: String(data.inventory.totalLowStockProducts),
        detail: 'Needs attention',
        icon: 'warning',
        tone: 'amber',
        route: '/inventory',
        warning: data.inventory.totalLowStockProducts > 0,
      },
      {
        label: 'Out of Stock Products',
        value: String(data.inventory.totalOutOfStockProducts),
        detail: 'Restock required',
        icon: 'remove_shopping_cart',
        tone: 'red',
        route: '/inventory',
        warning: data.inventory.totalOutOfStockProducts > 0,
      },
      {
        label: 'Total Pending Customer Udhar',
        value: this.formatCurrency(data.pendingCustomerUdhar),
        detail: 'Registered customers',
        icon: 'account_balance_wallet',
        tone: 'cyan',
        route: '/customers',
        warning: false,
      },
    ];
  });

  ngOnInit(): void {
    this.loadSummary();
  }

  protected loadSummary(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.dashboardApi
      .getSummary()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (summary) => {
          this.summary.set(summary);
          this.isLoading.set(false);
        },
        error: (error: unknown) => {
          console.error('Failed to load dashboard summary.', error);
          this.errorMessage.set(this.getLoadErrorMessage(error));
          this.isLoading.set(false);
        },
      });
  }

  protected formatCurrency(value: string): string {
    const amount = Number(value);
    return Number.isFinite(amount) ? this.currencyFormatter.format(amount) : '—';
  }

  protected formatQuantity(value: string): string {
    const quantity = Number(value);
    return Number.isFinite(quantity) ? this.quantityFormatter.format(quantity) : value;
  }

  private getLoadErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse && error.status === 0) {
      return 'Could not reach the backend. Check that it is running and try again.';
    }
    return 'The dashboard summary could not be loaded. Please try again.';
  }
}
