import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { InventoryService } from '../inventory/inventory.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReportsPeriod } from './dto/reports-summary-query.dto.js';

const REPORT_TIME_ZONE = 'Asia/Kolkata';
const KOLKATA_OFFSET_MILLISECONDS = 330 * 60 * 1000;

interface DateRange {
  start: Date;
  endExclusive: Date;
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  async getSummary(period: ReportsPeriod = '30d', now = new Date()) {
    const { current, previous } = this.getDateRanges(period, now);
    const currentRange = { gte: current.start, lt: current.endExclusive };
    const previousRange = { gte: previous.start, lt: previous.endExclusive };

    const [
      currentSales,
      previousSales,
      missingCostSnapshotItemCount,
      saleItemsWithCost,
      pendingCustomerUdhar,
      inventory,
    ] = await Promise.all([
      this.prisma.sale.aggregate({
        where: { saleDate: currentRange },
        _sum: { totalAmount: true },
        _count: { _all: true },
      }),
      this.prisma.sale.aggregate({
        where: { saleDate: previousRange },
        _sum: { totalAmount: true },
      }),
      this.prisma.saleItem.count({
        where: {
          costPriceAtSale: null,
          sale: { saleDate: currentRange },
        },
      }),
      this.prisma.saleItem.findMany({
        where: {
          costPriceAtSale: { not: null },
          sale: { saleDate: currentRange },
        },
        select: {
          quantity: true,
          costPriceAtSale: true,
          lineTotal: true,
        },
      }),
      this.getPendingCustomerUdhar(),
      this.inventory.getSummary(),
    ]);

    const salesTotal = currentSales._sum.totalAmount ?? new Prisma.Decimal(0);
    const previousSalesTotal = previousSales._sum.totalAmount ?? new Prisma.Decimal(0);
    const salesTransactionCount = currentSales._count._all;
    const averageOrderValue =
      salesTransactionCount === 0
        ? new Prisma.Decimal(0)
        : salesTotal.div(salesTransactionCount).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const salesGrowthPercent = previousSalesTotal.isZero()
      ? null
      : salesTotal
          .minus(previousSalesTotal)
          .div(previousSalesTotal)
          .mul(100)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
          .toString();

    const grossProfit = saleItemsWithCost.reduce((total, item) => {
      if (item.costPriceAtSale === null) return total;
      return total.plus(item.lineTotal.minus(item.quantity.mul(item.costPriceAtSale)));
    }, new Prisma.Decimal(0));

    return {
      period,
      periodStart: current.start.toISOString(),
      periodEndExclusive: current.endExclusive.toISOString(),
      salesTotal: salesTotal.toString(),
      salesTransactionCount,
      salesGrowthPercent,
      averageOrderValue: averageOrderValue.toString(),
      grossProfit: grossProfit.toString(),
      profitDataIncomplete: missingCostSnapshotItemCount > 0,
      missingCostSnapshotItemCount,
      inventory,
      pendingCustomerUdhar,
    };
  }

  async getPendingCustomerUdhar(): Promise<string> {
    const registeredCustomerSales = await this.prisma.sale.aggregate({
      where: { customerId: { not: null } },
      _sum: { totalAmount: true, amountPaid: true },
    });
    const total = registeredCustomerSales._sum.totalAmount ?? new Prisma.Decimal(0);
    const paid = registeredCustomerSales._sum.amountPaid ?? new Prisma.Decimal(0);
    const pending = total.minus(paid);
    return pending.greaterThan(0) ? pending.toString() : '0';
  }

  getPeriodWindow(period: ReportsPeriod, now = new Date()): DateRange {
    return this.getDateRanges(period, now).current;
  }

  private getDateRanges(period: ReportsPeriod, now: Date): {
    current: DateRange;
    previous: DateRange;
  } {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: REPORT_TIME_ZONE,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(now);
    const year = Number(parts.find((part) => part.type === 'year')?.value);
    const month = Number(parts.find((part) => part.type === 'month')?.value);
    const day = Number(parts.find((part) => part.type === 'day')?.value);

    const localToday = new Date(Date.UTC(year, month - 1, day));
    const localCurrentEnd = new Date(localToday);
    localCurrentEnd.setUTCDate(localCurrentEnd.getUTCDate() + 1);

    let localCurrentStart: Date;
    let localPreviousStart: Date;
    if (period === '12m') {
      localCurrentStart = this.shiftMonths(localCurrentEnd, -12);
      localPreviousStart = new Date(
        localCurrentStart.getTime() - (localCurrentEnd.getTime() - localCurrentStart.getTime()),
      );
    } else {
      const days = period === '7d' ? 7 : 30;
      localCurrentStart = new Date(localToday);
      localCurrentStart.setUTCDate(localCurrentStart.getUTCDate() - days + 1);
      localPreviousStart = new Date(localCurrentStart);
      localPreviousStart.setUTCDate(localPreviousStart.getUTCDate() - days);
    }

    return {
      current: {
        start: this.toKolkataBoundary(localCurrentStart),
        endExclusive: this.toKolkataBoundary(localCurrentEnd),
      },
      previous: {
        start: this.toKolkataBoundary(localPreviousStart),
        endExclusive: this.toKolkataBoundary(localCurrentStart),
      },
    };
  }

  private toKolkataBoundary(localDate: Date): Date {
    return new Date(localDate.getTime() - KOLKATA_OFFSET_MILLISECONDS);
  }

  private shiftMonths(date: Date, amount: number): Date {
    const targetMonth = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + amount, 1),
    );
    const lastDayOfTargetMonth = new Date(
      Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0),
    ).getUTCDate();
    targetMonth.setUTCDate(Math.min(date.getUTCDate(), lastDayOfTargetMonth));
    return targetMonth;
  }
}
