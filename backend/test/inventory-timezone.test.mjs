import assert from 'node:assert/strict';
import test from 'node:test';
import { InventoryService } from '../dist/inventory/inventory.service.js';

function createService() {
  let query;
  const service = new InventoryService({
    inventoryTransaction: {
      findMany: async (args) => {
        query = args;
        return [];
      },
    },
  });
  return { service, getQuery: () => query };
}

test('date-only transaction filters cover the complete Asia/Kolkata calendar day', async () => {
  const { service, getQuery } = createService();

  await service.getTransactions({
    startDate: '2026-12-20',
    endDate: '2026-12-20',
  });

  assert.deepEqual(getQuery().where.createdAt, {
    gte: new Date('2026-12-19T18:30:00.000Z'),
    lt: new Date('2026-12-20T18:30:00.000Z'),
  });
});

test('timezone-free timestamps are interpreted in Asia/Kolkata', async () => {
  const { service, getQuery } = createService();

  await service.getTransactions({
    startDate: '2026-12-20T09:15:00',
    endDate: '2026-12-20T10:45:00',
  });

  assert.deepEqual(getQuery().where.createdAt, {
    gte: new Date('2026-12-20T03:45:00.000Z'),
    lte: new Date('2026-12-20T05:15:00.000Z'),
  });
});

test('explicit timestamp offsets remain absolute instants', async () => {
  const { service, getQuery } = createService();

  await service.getTransactions({
    startDate: '2026-12-20T09:15:00+05:30',
    endDate: '2026-12-20T04:00:00Z',
  });

  assert.deepEqual(getQuery().where.createdAt, {
    gte: new Date('2026-12-20T03:45:00.000Z'),
    lte: new Date('2026-12-20T04:00:00.000Z'),
  });
});
