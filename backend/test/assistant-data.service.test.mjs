import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma } from '@prisma/client';
import { AssistantDataService } from '../dist/assistant/assistant-data.service.js';

test('reports incomplete historical gross profit without substituting current costs', async () => {
  const reports = {
    getSummary: async () => ({
      period: '7d',
      periodStart: '2026-12-15T18:30:00.000Z',
      periodEndExclusive: '2026-12-22T18:30:00.000Z',
      salesTotal: '150',
      salesTransactionCount: 3,
      salesGrowthPercent: '50',
      averageOrderValue: '50',
      grossProfit: '17',
      profitDataIncomplete: true,
      missingCostSnapshotItemCount: 1,
    }),
    getPeriodWindow: () => ({
      start: new Date('2026-12-15T18:30:00.000Z'),
      endExclusive: new Date('2026-12-22T18:30:00.000Z'),
    }),
    getPendingCustomerUdhar: async () => '42.25',
  };
  const service = new AssistantDataService({}, reports, {});

  const result = await service.execute('get_sales_summary', { period: '7d' });

  assert.equal(result.data.grossProfit, '17');
  assert.equal(result.data.profitDataIncomplete, true);
  assert.match(result.warnings[0], /1 sale item.*historical cost snapshots/);
  assert.match(result.warnings[0], /not substituted/);
});

test('uses decimal values and excludes customer phone and address from credit results', async () => {
  let customerQuery;
  const prisma = {
    customer: {
      findMany: async (query) => {
        customerQuery = query;
        return [{
          name: 'Ravi',
          phone: 'secret-phone',
          address: 'secret-address',
          sales: [{
            totalAmount: new Prisma.Decimal('100.25'),
            amountPaid: new Prisma.Decimal('40'),
          }],
        }];
      },
    },
  };
  const service = new AssistantDataService(
    prisma,
    { getPendingCustomerUdhar: async () => '42.25' },
    {},
  );

  const result = await service.execute('get_customer_credit', { customerName: 'Ravi' });

  assert.deepEqual(result.data.customers, [{ name: 'Ravi', outstandingBalance: '60.25' }]);
  assert.equal(JSON.stringify(result).includes('secret-phone'), false);
  assert.equal(JSON.stringify(result).includes('secret-address'), false);
  assert.equal('phone' in customerQuery.select, false);
  assert.equal('address' in customerQuery.select, false);
  assert.equal(
    (await service.execute('get_customer_credit', {})).data.totalOutstanding,
    '42.25',
  );
});

test('returns bounded low-stock details using only requested inventory fields', async () => {
  let selectedDetails = [];
  const prisma = {
    product: {
      findMany: async (query) => {
        if (query.select?.stockQuantity) {
          return [
            {
              id: 1,
              stockQuantity: new Prisma.Decimal('0'),
              minimumStockLevel: new Prisma.Decimal('5'),
            },
            {
              id: 2,
              stockQuantity: new Prisma.Decimal('4'),
              minimumStockLevel: new Prisma.Decimal('3'),
            },
            {
              id: 3,
              stockQuantity: new Prisma.Decimal('2'),
              minimumStockLevel: new Prisma.Decimal('2'),
            },
          ];
        }
        selectedDetails = query.select;
        return [
          { id: 1, name: 'Rice', unit: 'kg', category: { name: 'Grains' } },
          { id: 3, name: 'Oil', unit: 'L', category: { name: 'Cooking' } },
        ];
      },
    },
  };
  const service = new AssistantDataService(prisma, {}, {});

  const result = await service.execute('get_low_stock_products', {});

  assert.deepEqual(result.data.products.map((product) => product.name), ['Rice', 'Oil']);
  assert.deepEqual(result.data.products.map((product) => product.status), [
    'out of stock',
    'low stock',
  ]);
  assert.equal(result.data.products[1].stockQuantity, '2');
  assert.equal('sellingPrice' in selectedDetails, false);
});

test('formats purchase totals as decimal strings and respects the India-calendar period', async () => {
  let purchaseQuery;
  const prisma = {
    purchase: {
      aggregate: async (query) => {
        purchaseQuery = query;
        return {
          _sum: {
            totalAmount: new Prisma.Decimal('123.45'),
            amountPaid: new Prisma.Decimal('100'),
          },
          _count: { _all: 2 },
        };
      },
    },
  };
  const range = {
    start: new Date('2026-12-15T18:30:00.000Z'),
    endExclusive: new Date('2026-12-22T18:30:00.000Z'),
  };
  const service = new AssistantDataService(
    prisma,
    { getPeriodWindow: () => range },
    {},
  );

  const result = await service.execute('get_purchase_summary', { period: '7d' });

  assert.deepEqual(purchaseQuery.where.purchaseDate, {
    gte: range.start,
    lt: range.endExclusive,
  });
  assert.deepEqual(result.data, {
    period: '7d',
    purchaseCount: 2,
    totalAmount: '123.45',
    amountPaid: '100',
    pendingAmount: '23.45',
  });
});

test('rejects unknown data operations without invoking database methods', async () => {
  const prisma = new Proxy({}, {
    get() {
      throw new Error('Unexpected database access');
    },
  });
  const service = new AssistantDataService(prisma, {}, {});

  assert.equal(await service.execute('delete_all_products', {}), null);
});
