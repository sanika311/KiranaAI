import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InventoryTransactionType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { InventoryTransactionsQueryDto } from './dto/inventory-transactions-query.dto.js';

@Injectable()
export class InventoryService {
  private readonly kolkataOffsetMilliseconds = 330 * 60 * 1000;

  constructor(private readonly prisma: PrismaService) {}

  async getSummary() {
    const products = await this.prisma.product.findMany({
      where: { isActive: true },
      select: {
        stockQuantity: true,
        minimumStockLevel: true,
        costPrice: true,
      },
    });

    let totalLowStockProducts = 0;
    let totalOutOfStockProducts = 0;
    const totalInventoryValue = products.reduce((value, product) => {
      if (product.stockQuantity.isZero()) {
        totalOutOfStockProducts += 1;
      } else if (product.stockQuantity.lessThanOrEqualTo(product.minimumStockLevel)) {
        totalLowStockProducts += 1;
      }

      return value.plus(product.stockQuantity.mul(product.costPrice));
    }, new Prisma.Decimal(0));

    return {
      totalActiveProducts: products.length,
      totalLowStockProducts,
      totalOutOfStockProducts,
      totalInventoryValue: totalInventoryValue.toString(),
    };
  }

  async getTransactions(query: InventoryTransactionsQueryDto) {
    const startDate = query.startDate ? this.parseDateFilter(query.startDate) : undefined;
    const endDateIsDateOnly = query.endDate ? this.isDateOnly(query.endDate) : false;
    const endDate = query.endDate
      ? endDateIsDateOnly
        ? this.kolkataMidnight(query.endDate, 1)
        : this.parseDateFilter(query.endDate)
      : undefined;

    if (
      startDate &&
      endDate &&
      (endDateIsDateOnly ? startDate >= endDate : startDate > endDate)
    ) {
      throw new BadRequestException('startDate must be on or before endDate');
    }

    const createdAtFilter: Prisma.DateTimeFilter = {
      ...(startDate ? { gte: startDate } : {}),
      ...(endDate
        ? endDateIsDateOnly
          ? { lt: endDate }
          : { lte: endDate }
        : {}),
    };
    const transactions = await this.prisma.inventoryTransaction.findMany({
      where: {
        ...(query.productId === undefined ? {} : { productId: query.productId }),
        ...(query.transactionType === undefined ? {} : { type: query.transactionType }),
        ...(startDate || endDate ? { createdAt: createdAtFilter } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: { product: { select: { id: true, name: true } } },
    });

    return transactions.map((transaction) => ({
      id: transaction.id,
      productId: transaction.productId,
      productName: transaction.product.name,
      type: transaction.type,
      quantity: transaction.quantity.toNumber(),
      note: transaction.note,
      createdAt: transaction.createdAt,
      saleId: transaction.saleId,
      purchaseId: transaction.purchaseId,
    }));
  }

  async getProductStock(id: number) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        sku: true,
        stockQuantity: true,
        minimumStockLevel: true,
        unit: true,
        costPrice: true,
        sellingPrice: true,
      },
    });
    if (!product) throw new NotFoundException(`Product ${id} was not found`);

    return {
      id: product.id,
      name: product.name,
      sku: product.sku,
      stockQuantity: product.stockQuantity.toNumber(),
      minimumStockLevel: product.minimumStockLevel.toNumber(),
      unit: product.unit,
      costPrice: product.costPrice.toString(),
      sellingPrice: product.sellingPrice.toString(),
      estimatedInventoryValue: product.stockQuantity.mul(product.costPrice).toString(),
    };
  }

  private parseDateFilter(value: string): Date {
    if (this.isDateOnly(value)) return this.kolkataMidnight(value);

    if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
      return new Date(value);
    }

    const match =
      /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/i.exec(value);
    if (!match) {
      throw new BadRequestException('Date filters must be ISO dates or timestamps');
    }

    const [, year, month, day, hour, minute, second = '0', fraction = ''] = match;
    const date = new Date(0);
    date.setUTCFullYear(Number(year), Number(month) - 1, Number(day));
    date.setUTCHours(
      Number(hour),
      Number(minute),
      Number(second),
      Number((fraction + '000').slice(0, 3)),
    );
    return new Date(date.getTime() - this.kolkataOffsetMilliseconds);
  }

  private isDateOnly(value: string): boolean {
    return /^\d{4}-\d{2}-\d{2}$/.test(value);
  }

  private kolkataMidnight(value: string, dayOffset = 0): Date {
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day + dayOffset);
    date.setUTCHours(0, 0, 0, 0);
    return new Date(date.getTime() - this.kolkataOffsetMilliseconds);
  }
}
