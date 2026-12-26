import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReportsService } from '../reports/reports.service.js';
import { ReportsPeriod } from '../reports/dto/reports-summary-query.dto.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { AssistantDataResult } from './assistant.types.js';

const MAX_RETURNED_PRODUCTS = 10;

@Injectable()
export class AssistantDataService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reports: ReportsService,
    private readonly inventory: InventoryService,
  ) {}

  async execute(name: string, args: Record<string, unknown>): Promise<AssistantDataResult | null> {
    switch (name) {
      case 'get_sales_summary':
        return this.getSalesSummary(this.readPeriod(args));
      case 'get_inventory_summary':
        return this.getInventorySummary();
      case 'get_low_stock_products':
        return this.getLowStockProducts();
      case 'get_product_details':
        return this.getProductDetails(this.readSearchTerm(args));
      case 'get_top_selling_products':
        return this.getTopSellingProducts(this.readPeriod(args));
      case 'get_purchase_summary':
        return this.getPurchaseSummary(this.readPeriod(args));
      case 'get_customer_credit':
        return this.getCustomerCredit(this.readOptionalCustomerName(args));
      default:
        return null;
    }
  }

  private async getSalesSummary(period: ReportsPeriod): Promise<AssistantDataResult> {
    const summary = await this.reports.getSummary(period);
    const warnings = summary.profitDataIncomplete
      ? [
          `Gross profit excludes ${summary.missingCostSnapshotItemCount} sale item(s) without historical cost snapshots. Current product costs were not substituted.`,
        ]
      : [];

    return {
      source: {
        name: 'Reports summary',
        periodStart: summary.periodStart,
        periodEndExclusive: summary.periodEndExclusive,
      },
      data: {
        period: summary.period,
        salesTotal: summary.salesTotal,
        salesTransactionCount: summary.salesTransactionCount,
        salesGrowthPercent: summary.salesGrowthPercent,
        averageOrderValue: summary.averageOrderValue,
        grossProfit: summary.grossProfit,
        profitDataIncomplete: summary.profitDataIncomplete,
        missingCostSnapshotItemCount: summary.missingCostSnapshotItemCount,
      },
      warnings,
    };
  }

  private async getInventorySummary(): Promise<AssistantDataResult> {
    const inventory = await this.inventory.getSummary();
    return {
      source: { name: 'Inventory summary', asOf: new Date().toISOString() },
      data: {
        ...inventory,
        inventoryValueMeaning:
          'Estimated current inventory value uses current product cost prices; it is not historical sales profit.',
      },
      warnings: [],
    };
  }

  private async getLowStockProducts(): Promise<AssistantDataResult> {
    const stockLevels = await this.prisma.product.findMany({
      where: { isActive: true },
      select: { id: true, stockQuantity: true, minimumStockLevel: true },
    });
    const lowStock = stockLevels
      .filter((product) => product.stockQuantity.lessThanOrEqualTo(product.minimumStockLevel))
      .sort((left, right) => {
        const quantityOrder = left.stockQuantity.comparedTo(right.stockQuantity);
        return quantityOrder || left.id - right.id;
      });
    const selected = lowStock.slice(0, MAX_RETURNED_PRODUCTS);

    const details = selected.length
      ? await this.prisma.product.findMany({
          where: { id: { in: selected.map((product) => product.id) } },
          select: {
            id: true,
            name: true,
            unit: true,
            category: { select: { name: true } },
          },
        })
      : [];
    const detailsById = new Map(details.map((product) => [product.id, product]));
    const products = selected.map((product) => {
      const detail = detailsById.get(product.id);
      if (!detail) throw new Error(`Low-stock product ${product.id} was not found`);
      return {
        name: detail.name,
        category: detail.category.name,
        unit: detail.unit,
        stockQuantity: product.stockQuantity.toString(),
        minimumStockLevel: product.minimumStockLevel.toString(),
        status: product.stockQuantity.isZero() ? 'out of stock' : 'low stock',
      };
    });

    return {
      source: { name: 'Current low-stock products', asOf: new Date().toISOString() },
      data: {
        products,
        truncated: lowStock.length > MAX_RETURNED_PRODUCTS,
      },
      warnings: [],
    };
  }

  private async getProductDetails(searchTerm: string): Promise<AssistantDataResult> {
    const products = await this.prisma.product.findMany({
      where: {
        isActive: true,
        OR: [
          { name: { contains: searchTerm, mode: 'insensitive' } },
          { sku: { contains: searchTerm, mode: 'insensitive' } },
        ],
      },
      orderBy: { name: 'asc' },
      take: MAX_RETURNED_PRODUCTS + 1,
      select: {
        name: true,
        unit: true,
        sellingPrice: true,
        stockQuantity: true,
        minimumStockLevel: true,
        category: { select: { name: true } },
      },
    });

    return {
      source: { name: 'Active product catalog', asOf: new Date().toISOString() },
      data: {
        products: products.slice(0, MAX_RETURNED_PRODUCTS).map((product) => ({
          name: product.name,
          category: product.category.name,
          unit: product.unit,
          sellingPrice: product.sellingPrice.toString(),
          stockQuantity: product.stockQuantity.toString(),
          minimumStockLevel: product.minimumStockLevel.toString(),
        })),
        truncated: products.length > MAX_RETURNED_PRODUCTS,
      },
      warnings: [],
    };
  }

  private async getTopSellingProducts(period: ReportsPeriod): Promise<AssistantDataResult> {
    const range = this.reports.getPeriodWindow(period);
    const groups = await this.prisma.saleItem.groupBy({
      by: ['productId'],
      where: { sale: { saleDate: { gte: range.start, lt: range.endExclusive } } },
      _sum: { quantity: true, lineTotal: true },
      orderBy: [
        { _sum: { quantity: 'desc' } },
        { _sum: { lineTotal: 'desc' } },
        { productId: 'asc' },
      ],
      take: MAX_RETURNED_PRODUCTS,
    });
    const products = groups.length
      ? await this.prisma.product.findMany({
          where: { id: { in: groups.map((group) => group.productId) } },
          select: { id: true, name: true },
        })
      : [];
    const namesById = new Map(products.map((product) => [product.id, product.name]));

    return {
      source: {
        name: 'Top-selling products',
        periodStart: range.start.toISOString(),
        periodEndExclusive: range.endExclusive.toISOString(),
      },
      data: {
        products: groups.map((group) => {
          const name = namesById.get(group.productId);
          if (name === undefined) throw new Error(`Product ${group.productId} was not found`);
          return {
            name,
            quantitySold: (group._sum.quantity ?? new Prisma.Decimal(0)).toString(),
            salesTotal: (group._sum.lineTotal ?? new Prisma.Decimal(0)).toString(),
          };
        }),
      },
      warnings: [],
    };
  }

  private async getPurchaseSummary(period: ReportsPeriod): Promise<AssistantDataResult> {
    const range = this.reports.getPeriodWindow(period);
    const purchases = await this.prisma.purchase.aggregate({
      where: { purchaseDate: { gte: range.start, lt: range.endExclusive } },
      _sum: { totalAmount: true, amountPaid: true },
      _count: { _all: true },
    });
    const total = purchases._sum.totalAmount ?? new Prisma.Decimal(0);
    const paid = purchases._sum.amountPaid ?? new Prisma.Decimal(0);
    const pending = total.minus(paid);

    return {
      source: {
        name: 'Purchase summary',
        periodStart: range.start.toISOString(),
        periodEndExclusive: range.endExclusive.toISOString(),
      },
      data: {
        period,
        purchaseCount: purchases._count._all,
        totalAmount: total.toString(),
        amountPaid: paid.toString(),
        pendingAmount: pending.greaterThan(0) ? pending.toString() : '0',
      },
      warnings: [],
    };
  }

  private async getCustomerCredit(customerName?: string): Promise<AssistantDataResult> {
    const asOf = new Date().toISOString();
    if (!customerName) {
      return {
        source: { name: 'Customer Khata outstanding balance', asOf },
        data: { totalOutstanding: await this.reports.getPendingCustomerUdhar() },
        warnings: [],
      };
    }

    const customers = await this.prisma.customer.findMany({
      where: { name: { contains: customerName, mode: 'insensitive' } },
      orderBy: { name: 'asc' },
      take: 5,
      select: {
        name: true,
        sales: { select: { totalAmount: true, amountPaid: true } },
      },
    });

    return {
      source: { name: 'Customer Khata lookup', asOf },
      data: {
        customers: customers.map((customer) => {
          const outstandingBalance = customer.sales.reduce((balance, sale) => {
            const pending = sale.totalAmount.minus(sale.amountPaid);
            return pending.greaterThan(0) ? balance.plus(pending) : balance;
          }, new Prisma.Decimal(0));
          return {
            name: customer.name,
            outstandingBalance: outstandingBalance.toString(),
          };
        }),
      },
      warnings: [],
    };
  }

  private readPeriod(args: Record<string, unknown>): ReportsPeriod {
    const period = args['period'];
    if (period === '7d' || period === '30d' || period === '12m') return period;
    throw new BadRequestException('The requested report period is not supported.');
  }

  private readSearchTerm(args: Record<string, unknown>): string {
    const searchTerm = args['searchTerm'];
    if (typeof searchTerm !== 'string' || !searchTerm.trim() || searchTerm.length > 100) {
      throw new BadRequestException('A product name or SKU search term is required.');
    }
    return searchTerm.trim();
  }

  private readOptionalCustomerName(args: Record<string, unknown>): string | undefined {
    const customerName = args['customerName'];
    if (customerName === undefined) return undefined;
    if (typeof customerName !== 'string' || !customerName.trim() || customerName.length > 100) {
      throw new BadRequestException('The customer name is invalid.');
    }
    return customerName.trim();
  }
}
