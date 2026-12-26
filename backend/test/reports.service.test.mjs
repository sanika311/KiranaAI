import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma } from '@prisma/client';
import { ReportsService } from '../dist/reports/reports.service.js';

const now = new Date('2026-12-21T18:45:00.000Z');

function createService() {
  const calls = [];
  const prisma = {
    sale: {
      aggregate: async (args) => {
        calls.push(args);
        if (args.where.customerId) {
          return {
            _sum: {
              totalAmount: new Prisma.Decimal('40'),
              amountPaid: new Prisma.Decimal('25'),
            },
          };
        }

        if (args._count) {
          return {
            _sum: { totalAmount: new Prisma.Decimal('150') },
            _count: { _all: 3 },
          };
        }

        return { _sum: { totalAmount: new Prisma.Decimal('100') } };
      },
    },
    saleItem: {
      count: async (args) => {
        calls.push(args);
        return 1;
      },
      findMany: async (args) => {
        calls.push(args);
        return [
          {
            quantity: new Prisma.Decimal('2'),
            costPriceAtSale: new Prisma.Decimal('10'),
            lineTotal: new Prisma.Decimal('30'),
          },
          {
            quantity: new Prisma.Decimal('1'),
            costPriceAtSale: new Prisma.Decimal('5'),
            lineTotal: new Prisma.Decimal('12'),
          },
        ];
      },
    },
  };
  const inventory = {
    getSummary: async () => ({
      totalActiveProducts: 12,
      totalLowStockProducts: 2,
      totalOutOfStockProducts: 1,
      totalInventoryValue: '1234.56',
    }),
  };

  return {
    service: new ReportsService(prisma, inventory),
    calls,
  };
}

test('calculates report metrics using Decimal and snapshot costs', async () => {
  const { service, calls } = createService();
  const summary = await service.getSummary('7d', now);

  assert.equal(summary.periodStart, '2026-12-15T18:30:00.000Z');
  assert.equal(summary.periodEndExclusive, '2026-12-22T18:30:00.000Z');
  assert.equal(summary.salesTotal, '150');
  assert.equal(summary.salesTransactionCount, 3);
  assert.equal(summary.salesGrowthPercent, '50');
  assert.equal(summary.averageOrderValue, '50');
  assert.equal(summary.grossProfit, '17');
  assert.equal(summary.profitDataIncomplete, true);
  assert.equal(summary.missingCostSnapshotItemCount, 1);
  assert.equal(summary.pendingCustomerUdhar, '15');
  assert.equal(summary.inventory.totalActiveProducts, 12);

  const snapshotQuery = calls.find(
    (call) => call.where.costPriceAtSale?.not === null,
  );
  assert.ok(snapshotQuery);
  assert.equal(snapshotQuery.where.sale.saleDate.gte.toISOString(), summary.periodStart);
  assert.equal(
    snapshotQuery.where.sale.saleDate.lt.toISOString(),
    summary.periodEndExclusive,
  );
});

test('uses Asia/Kolkata calendar month boundaries for the 12-month period', async () => {
  const { service } = createService();
  const summary = await service.getSummary('12m', now);

  assert.equal(summary.periodStart, '2025-12-22T18:30:00.000Z');
  assert.equal(summary.periodEndExclusive, '2026-12-22T18:30:00.000Z');
});

test('uses complete Asia/Kolkata calendar-day windows for 30-day reports', async () => {
  const { service, calls } = createService();
  const summary = await service.getSummary('30d', now);
  const currentSalesQuery = calls.find((call) => call._count);
  const previousSalesQuery = calls.find(
    (call) => call.where.saleDate?.gte.toISOString() === '2026-10-23T18:30:00.000Z',
  );

  assert.equal(summary.periodStart, '2026-11-22T18:30:00.000Z');
  assert.equal(summary.periodEndExclusive, '2026-12-22T18:30:00.000Z');
  assert.equal(currentSalesQuery.where.saleDate.gte.toISOString(), summary.periodStart);
  assert.equal(previousSalesQuery.where.saleDate.lt.toISOString(), summary.periodStart);
});

test('returns unavailable growth and zero average when there are no sales', async () => {
  const { service } = createService();
  service['prisma'].sale.aggregate = async (args) => {
    if (args.where.customerId) {
      return { _sum: { totalAmount: null, amountPaid: null } };
    }
    return {
      _sum: { totalAmount: null },
      _count: { _all: 0 },
    };
  };

  const summary = await service.getSummary('30d', now);

  assert.equal(summary.salesTotal, '0');
  assert.equal(summary.salesTransactionCount, 0);
  assert.equal(summary.averageOrderValue, '0');
  assert.equal(summary.salesGrowthPercent, null);
});
