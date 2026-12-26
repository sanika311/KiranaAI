import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, Subject } from 'rxjs';
import { ReportsApiService } from './reports-api.service';
import { ReportsPage } from './reports';
import { ReportsSummary } from './reports.model';

const summary: ReportsSummary = {
  period: '30d',
  periodStart: '2026-11-22T18:30:00.000Z',
  periodEndExclusive: '2026-12-22T18:30:00.000Z',
  salesTotal: '1250.50',
  salesTransactionCount: 5,
  salesGrowthPercent: '12.5',
  averageOrderValue: '250.10',
  grossProfit: '120',
  profitDataIncomplete: true,
  missingCostSnapshotItemCount: 2,
  inventory: {
    totalActiveProducts: 20,
    totalLowStockProducts: 3,
    totalOutOfStockProducts: 1,
    totalInventoryValue: '5400.75',
  },
  pendingCustomerUdhar: '900.25',
};

describe('ReportsPage', () => {
  let reportsApi: { getSummary: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    reportsApi = { getSummary: vi.fn(() => of(summary)) };
    await TestBed.configureTestingModule({
      imports: [ReportsPage],
      providers: [{ provide: ReportsApiService, useValue: reportsApi }],
    }).compileComponents();
  });

  it('displays API metrics and warns when historical profit costs are missing', async () => {
    const fixture = TestBed.createComponent(ReportsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(reportsApi.getSummary).toHaveBeenCalledWith('30d');
    expect(fixture.nativeElement.textContent).toContain('₹1,250.50');
    expect(fixture.nativeElement.textContent).toContain('₹120.00');
    expect(fixture.nativeElement.textContent).toContain('Low stock products3');
    expect(fixture.nativeElement.textContent).toContain('2 sale item(s) have no historical cost snapshot');
    expect(fixture.nativeElement.textContent).not.toContain('demo figures');
  });

  it('shows an empty-period message with the actual zero-valued summary', async () => {
    reportsApi.getSummary.mockReturnValue(
      of({
        ...summary,
        salesTotal: '0',
        salesTransactionCount: 0,
        salesGrowthPercent: null,
        averageOrderValue: '0',
        grossProfit: '0',
        profitDataIncomplete: false,
        missingCostSnapshotItemCount: 0,
      }),
    );
    const fixture = TestBed.createComponent(ReportsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No sales were recorded in this period.');
    expect(fixture.nativeElement.textContent).toContain('Sales growth');
    expect(fixture.nativeElement.textContent).toContain('—');
  });

  it('shows a loading state then provides retry after an API error', async () => {
    const response = new Subject<ReportsSummary>();
    reportsApi.getSummary.mockReturnValue(response.asObservable());
    const fixture = TestBed.createComponent(ReportsPage);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Loading reports');
    response.error(new HttpErrorResponse({ status: 0 }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Could not reach the backend');

    reportsApi.getSummary.mockReturnValue(of(summary));
    const buttons = fixture.nativeElement.querySelectorAll(
      'button',
    ) as NodeListOf<HTMLButtonElement>;
    const retryButton = Array.from(buttons).find((button) =>
      button.textContent?.includes('Retry'),
    );
    expect(retryButton).toBeDefined();
    retryButton!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(reportsApi.getSummary).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.textContent).toContain('₹1,250.50');
  });

  it('requests a fresh report when the selected period changes', async () => {
    const fixture = TestBed.createComponent(ReportsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const select = fixture.nativeElement.querySelector('[data-testid="report-period"]');
    select.value = '7d';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(reportsApi.getSummary).toHaveBeenLastCalledWith('7d');
  });

  it('exports a CSV built from the loaded API response', async () => {
    const fixture = TestBed.createComponent(ReportsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const originalCreateObjectUrl = URL.createObjectURL;
    const originalClick = HTMLAnchorElement.prototype.click;
    let exportedBlob: Blob | null = null;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn((blob: Blob) => {
        exportedBlob = blob;
        return 'blob:reports';
      }),
    });

    try {
      const component = fixture.componentInstance as unknown as { exportReport: () => void };
      component.exportReport();
      expect(clickSpy).toHaveBeenCalledOnce();
      expect(exportedBlob).not.toBeNull();
      expect(await exportedBlob!.text()).toContain('"Total sales","1250.50","30d"');
      expect(await exportedBlob!.text()).toContain('"Missing cost snapshot items","2","30d"');
    } finally {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        value: originalCreateObjectUrl,
      });
      HTMLAnchorElement.prototype.click = originalClick;
    }
  });
});
