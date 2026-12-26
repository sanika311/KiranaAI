import assert from 'node:assert/strict';
import test from 'node:test';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PurchasesService } from '../dist/purchases/purchases.service.js';

const supplier = { id: 1, name: 'Test Supplier', phone: null };
const purchaseRequest = {
  supplierId: supplier.id,
  purchaseDate: '2026-12-20',
  amountPaid: 4,
  items: [
    { productId: 1, quantity: 2.5, unitCost: 3.25 },
    { productId: 2, quantity: 1, unitCost: 4.1 },
  ],
};
const idempotencyKey = '783ba7d2-8e5c-4c07-8bcb-42d2ac61f4e3';

function createHarness({ inactiveProductId, failInventoryTransaction, serializationConflict } = {}) {
  const state = {
    products: new Map([
      [1, {
        id: 1,
        name: 'Product One',
        sku: 'ONE',
        isActive: inactiveProductId !== 1,
        stockQuantity: new Prisma.Decimal(10),
        costPrice: new Prisma.Decimal(2),
      }],
      [2, {
        id: 2,
        name: 'Product Two',
        sku: 'TWO',
        isActive: inactiveProductId !== 2,
        stockQuantity: new Prisma.Decimal(20),
        costPrice: new Prisma.Decimal(3),
      }],
    ]),
    purchases: [],
    inventoryTransactions: [],
    nextPurchaseId: 1,
  };

  const findPurchaseByKey = (key) =>
    state.purchases.find((purchase) => purchase.idempotencyKey === key) ?? null;

  const tx = {
    supplier: {
      findUnique: async ({ where }) => (where.id === supplier.id ? supplier : null),
    },
    product: {
      findMany: async ({ where }) =>
        where.id.in
          .map((id) => state.products.get(id))
          .filter((product) => product !== undefined),
      update: async ({ where, data }) => {
        const product = state.products.get(where.id);
        product.stockQuantity = product.stockQuantity.plus(data.stockQuantity.increment);
        if (data.costPrice) product.costPrice = data.costPrice;
        return product;
      },
    },
    purchase: {
      create: async ({ data }) => {
        const created = {
          id: state.nextPurchaseId++,
          idempotencyKey: data.idempotencyKey,
          requestHash: data.requestHash,
          supplierId: data.supplierId,
          supplier,
          purchaseDate: data.purchaseDate ?? new Date('2026-12-20T00:00:00.000Z'),
          totalAmount: data.totalAmount,
          amountPaid: data.amountPaid,
          items: data.items.create.map((item, index) => ({
            id: index + 1,
            ...item,
            product: state.products.get(item.productId),
          })),
        };
        state.purchases.push(created);
        return created;
      },
      findFirst: async ({ where }) =>
        state.purchases.find(
          (purchase) =>
            purchase.id !== where.id.not &&
            purchase.items.some((item) => item.productId === where.items.some.productId),
        ) ?? null,
      findUnique: async ({ where }) => findPurchaseByKey(where.idempotencyKey),
    },
    inventoryTransaction: {
      create: async ({ data }) => {
        if (failInventoryTransaction) throw new Error('Inventory transaction write failed');
        state.inventoryTransactions.push(data);
        return data;
      },
    },
  };

  const prisma = {
    purchase: {
      findUnique: async ({ where }) => findPurchaseByKey(where.idempotencyKey),
    },
    $transaction: async (callback) => {
      if (serializationConflict) throw serializationConflict;

      const snapshot = {
        products: new Map(
          [...state.products].map(([id, product]) => [
            id,
            {
              ...product,
              stockQuantity: new Prisma.Decimal(product.stockQuantity),
              costPrice: new Prisma.Decimal(product.costPrice),
            },
          ]),
        ),
        purchases: [...state.purchases],
        inventoryTransactions: [...state.inventoryTransactions],
        nextPurchaseId: state.nextPurchaseId,
      };

      try {
        return await callback(tx);
      } catch (error) {
        state.products = snapshot.products;
        state.purchases = snapshot.purchases;
        state.inventoryTransactions = snapshot.inventoryTransactions;
        state.nextPurchaseId = snapshot.nextPurchaseId;
        throw error;
      }
    },
  };

  return { service: new PurchasesService(prisma), state };
}

test('calculates Decimal totals, updates stock and records purchase movements', async () => {
  const { service, state } = createHarness();

  const purchase = await service.create(purchaseRequest, idempotencyKey);

  assert.equal(purchase.totalAmount, '12.23');
  assert.equal(purchase.amountPaid, '4');
  assert.equal(purchase.pendingAmount, '8.23');
  assert.equal(purchase.items[0].lineTotal, '8.13');
  assert.equal(purchase.items[0].unitCost, '3.25');
  assert.equal(state.products.get(1).stockQuantity.toString(), '12.5');
  assert.equal(state.products.get(2).stockQuantity.toString(), '21');
  assert.deepEqual(
    state.inventoryTransactions.map(({ productId, type, quantity, purchaseId }) => ({
      productId,
      type,
      quantity: quantity.toString(),
      purchaseId,
    })),
    [
      { productId: 1, type: 'PURCHASE_IN', quantity: '2.5', purchaseId: purchase.id },
      { productId: 2, type: 'PURCHASE_IN', quantity: '1', purchaseId: purchase.id },
    ],
  );
});

test('rejects inactive products without changing stock or creating a purchase', async () => {
  const { service, state } = createHarness({ inactiveProductId: 2 });

  await assert.rejects(
    service.create(purchaseRequest, idempotencyKey),
    (error) => error instanceof BadRequestException,
  );

  assert.equal(state.purchases.length, 0);
  assert.equal(state.products.get(1).stockQuantity.toString(), '10');
  assert.equal(state.products.get(2).stockQuantity.toString(), '20');
  assert.equal(state.inventoryTransactions.length, 0);
});

test('replays a successful request without applying stock movements twice', async () => {
  const { service, state } = createHarness();

  const first = await service.create(purchaseRequest, idempotencyKey);
  const replay = await service.create(purchaseRequest, idempotencyKey);

  assert.equal(replay.id, first.id);
  assert.equal(state.purchases.length, 1);
  assert.equal(state.products.get(1).stockQuantity.toString(), '12.5');
  assert.equal(state.inventoryTransactions.length, 2);
});

test('rejects reuse of an idempotency key with a different payload', async () => {
  const { service, state } = createHarness();
  await service.create(purchaseRequest, idempotencyKey);

  await assert.rejects(
    service.create({ ...purchaseRequest, amountPaid: 5 }, idempotencyKey),
    (error) => error instanceof ConflictException,
  );

  assert.equal(state.purchases.length, 1);
  assert.equal(state.inventoryTransactions.length, 2);
});

test('rolls back purchase, stock and movement writes when a transaction operation fails', async () => {
  const { service, state } = createHarness({ failInventoryTransaction: true });

  await assert.rejects(
    service.create(purchaseRequest, idempotencyKey),
    /Inventory transaction write failed/,
  );

  assert.equal(state.purchases.length, 0);
  assert.equal(state.products.get(1).stockQuantity.toString(), '10');
  assert.equal(state.products.get(2).stockQuantity.toString(), '20');
  assert.equal(state.inventoryTransactions.length, 0);
});

test('maps serialization conflicts to a retryable conflict response', async () => {
  const serializationConflict = new Prisma.PrismaClientKnownRequestError(
    'Serialization failure',
    { code: 'P2034', clientVersion: '6.19.3' },
  );
  const { service } = createHarness({ serializationConflict });

  await assert.rejects(
    service.create(purchaseRequest, idempotencyKey),
    (error) => error instanceof ConflictException,
  );
});
