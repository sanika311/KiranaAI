import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { InventoryService } from '../inventory/inventory.service.js';

const DASHBOARD_TIME_ZONE = 'Asia/Kolkata';
const ASIA_KOLKATA_OFFSET_MINUTES = 330;
const ASIA_KOLKATA_OFFSET_MS = ASIA_KOLKATA_OFFSET_MINUTES * 60 * 1000;

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  async getSummary() {
    const { todayStart, tomorrowStart, monthStart, nextMonthStart } =
      this.getDateBoundaries(new Date());
    const todayRange = { gte: todayStart, lt: tomorrowStart };
    const monthRange = { gte: monthStart, lt: nextMonthStart };

    const [
      todaySales,
      missingCostSnapshotItemCount,
      saleItemsWithCost,
      registeredCustomerSales,
      recentSales,
      topProductGroups,
      inventory,
    ] = await Promise.all([
      this.prisma.sale.aggregate({
        where: { saleDate: todayRange },
        _sum: { totalAmount: true },
      }),
      this.prisma.saleItem.count({
        where: {
          costPriceAtSale: null,
          sale: { saleDate: todayRange },
        },
      }),
      this.prisma.saleItem.findMany({
        where: {
          costPriceAtSale: { not: null },
          sale: { saleDate: todayRange },
        },
        select: {
          quantity: true,
          costPriceAtSale: true,
          lineTotal: true,
        },
      }),
      this.prisma.sale.aggregate({
        where: { customerId: { not: null } },
        _sum: { totalAmount: true, amountPaid: true },
      }),
      this.prisma.sale.findMany({
        orderBy: [{ saleDate: 'desc' }, { id: 'desc' }],
        take: 5,
        select: {
          id: true,
          saleDate: true,
          totalAmount: true,
          amountPaid: true,
          customer: { select: { name: true } },
        },
      }),
      this.prisma.saleItem.groupBy({
        by: ['productId'],
        where: { sale: { saleDate: monthRange } },
        _sum: { quantity: true, lineTotal: true },
        orderBy: [
          { _sum: { quantity: 'desc' } },
          { _sum: { lineTotal: 'desc' } },
          { productId: 'asc' },
        ],
        take: 5,
      }),
      this.inventory.getSummary(),
    ]);

    const todayGrossProfit = saleItemsWithCost.reduce((profit, item) => {
      if (item.costPriceAtSale === null) return profit;
      return profit.plus(item.lineTotal.minus(item.quantity.mul(item.costPriceAtSale)));
    }, new Prisma.Decimal(0));

    const registeredSalesTotal = registeredCustomerSales._sum.totalAmount ?? new Prisma.Decimal(0);
    const registeredSalesPaid = registeredCustomerSales._sum.amountPaid ?? new Prisma.Decimal(0);
    const pendingCustomerUdhar = registeredSalesTotal.minus(registeredSalesPaid);

    const topProductIds = topProductGroups.map((group) => group.productId);
    const topProducts = topProductIds.length
      ? await this.prisma.product.findMany({
          where: { id: { in: topProductIds } },
          select: { id: true, name: true },
        })
      : [];
    const productNames = new Map(topProducts.map((product) => [product.id, product.name]));

    const topSellingProducts = topProductGroups.map((group) => {
      const productName = productNames.get(group.productId);
      if (productName === undefined) {
        throw new Error(`Product ${group.productId} for a sale item was not found`);
      }

      return {
        productId: group.productId,
        productName,
        totalQuantitySold: (group._sum.quantity ?? new Prisma.Decimal(0)).toString(),
        revenue: (group._sum.lineTotal ?? new Prisma.Decimal(0)).toString(),
      };
    });

    return {
      todayTotalSales: (todaySales._sum.totalAmount ?? new Prisma.Decimal(0)).toString(),
      todayGrossProfit: todayGrossProfit.toString(),
      profitDataIncomplete: missingCostSnapshotItemCount > 0,
      missingCostSnapshotItemCount,
      inventory,
      pendingCustomerUdhar: pendingCustomerUdhar.greaterThan(0)
        ? pendingCustomerUdhar.toString()
        : '0',
      recentSales: recentSales.map((sale) => {
        const pendingAmount = sale.totalAmount.minus(sale.amountPaid);
        return {
          id: sale.id,
          saleDate: sale.saleDate,
          totalAmount: sale.totalAmount.toString(),
          amountPaid: sale.amountPaid.toString(),
          pendingAmount: pendingAmount.greaterThan(0) ? pendingAmount.toString() : '0',
          customerName: sale.customer?.name ?? 'Walk-in Customer',
        };
      }),
      topSellingProducts,
    };
  }

  private getDateBoundaries(now: Date) {
    const dateParts = new Intl.DateTimeFormat('en-US', {
      timeZone: DASHBOARD_TIME_ZONE,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(now);
    const year = Number(dateParts.find((part) => part.type === 'year')?.value);
    const month = Number(dateParts.find((part) => part.type === 'month')?.value);
    const day = Number(dateParts.find((part) => part.type === 'day')?.value);
    const toUtcBoundary = (utcYear: number, utcMonth: number, utcDay: number) =>
      new Date(
        Date.UTC(utcYear, utcMonth, utcDay) - ASIA_KOLKATA_OFFSET_MS,
      );

    return {
      todayStart: toUtcBoundary(year, month - 1, day),
      tomorrowStart: toUtcBoundary(year, month - 1, day + 1),
      monthStart: toUtcBoundary(year, month - 1, 1),
      nextMonthStart: toUtcBoundary(year, month, 1),
    };
  }
}
