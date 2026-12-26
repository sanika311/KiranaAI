import assert from 'node:assert/strict';
import test from 'node:test';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateSupplierDto } from '../dist/suppliers/dto/create-supplier.dto.js';
import { UpdateSupplierDto } from '../dist/suppliers/dto/update-supplier.dto.js';
import { SuppliersService } from '../dist/suppliers/suppliers.service.js';

function createHarness() {
  const state = {
    suppliers: new Map([
      [1, {
        id: 1,
        name: 'Shree Ganesh Traders',
        phone: '9876543210',
        address: 'Main Market',
      }],
      [2, {
        id: 2,
        name: 'Other Supplier',
        phone: '9123456780',
        address: null,
      }],
    ]),
    purchaseCounts: new Map([[1, 1]]),
    nextId: 3,
    deleteCalls: 0,
  };

  const tx = {
    supplier: {
      findMany: async () => [...state.suppliers.values()],
      findUnique: async ({ where }) => state.suppliers.get(where.id) ?? null,
      findFirst: async ({ where }) =>
        [...state.suppliers.values()].find((supplier) =>
          supplier.phone === where.phone &&
          (where.id?.not === undefined || supplier.id !== where.id.not),
        ) ?? null,
      create: async ({ data }) => {
        const supplier = {
          id: state.nextId++,
          name: data.name,
          phone: data.phone ?? null,
          address: data.address ?? null,
        };
        state.suppliers.set(supplier.id, supplier);
        return supplier;
      },
      update: async ({ where, data }) => {
        const current = state.suppliers.get(where.id);
        if (!current) throw new Error('Supplier not found during update');
        const supplier = {
          ...current,
          ...Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)),
        };
        state.suppliers.set(supplier.id, supplier);
        return supplier;
      },
      delete: async ({ where }) => {
        state.deleteCalls += 1;
        const supplier = state.suppliers.get(where.id);
        state.suppliers.delete(where.id);
        return supplier;
      },
    },
    purchase: {
      count: async ({ where }) => state.purchaseCounts.get(where.supplierId) ?? 0,
    },
  };

  const prisma = {
    supplier: {
      findMany: tx.supplier.findMany,
      findUnique: tx.supplier.findUnique,
    },
    $transaction: async (callback) => callback(tx),
  };

  return { service: new SuppliersService(prisma), state };
}

test('creates a supplier and normalizes omitted optional fields', async () => {
  const { service, state } = createHarness();

  const created = await service.create({ name: 'New Supplier' });

  assert.deepEqual(created, {
    id: 3,
    name: 'New Supplier',
    phone: null,
    address: null,
  });
  assert.equal(state.suppliers.has(created.id), true);
});

test('updates supplier details and rejects a duplicate phone number', async () => {
  const { service, state } = createHarness();

  const updated = await service.update(1, {
    name: 'Ganesh Wholesale',
    phone: '9000011111',
    address: 'New Market',
  });

  assert.equal(updated.name, 'Ganesh Wholesale');
  assert.equal(updated.phone, '9000011111');
  assert.equal(state.suppliers.get(1).address, 'New Market');
  await assert.rejects(
    service.update(1, { phone: '9123456780' }),
    ConflictException,
  );
  assert.equal(state.suppliers.get(1).phone, '9000011111');
});

test('validates required name and optional field length through the existing DTOs', async () => {
  const invalidCreate = plainToInstance(CreateSupplierDto, {
    name: '   ',
    phone: '1'.repeat(31),
    address: 'x'.repeat(256),
  });
  const createErrors = await validate(invalidCreate);
  assert.deepEqual(
    createErrors.map((error) => error.property).sort(),
    ['address', 'name', 'phone'],
  );

  const validCreate = plainToInstance(CreateSupplierDto, {
    name: '  Supplier Name  ',
    phone: '   ',
    address: '   ',
  });
  assert.deepEqual(await validate(validCreate), []);
  assert.equal(validCreate.name, 'Supplier Name');
  assert.equal(validCreate.phone, null);
  assert.equal(validCreate.address, null);

  const invalidUpdate = plainToInstance(UpdateSupplierDto, { name: '   ' });
  assert.deepEqual((await validate(invalidUpdate)).map((error) => error.property), ['name']);
});

test('rejects duplicate supplier phones on create', async () => {
  const { service } = createHarness();

  await assert.rejects(
    service.create({ name: 'Duplicate', phone: '9876543210' }),
    ConflictException,
  );
});

test('blocks deleting suppliers with purchase history without deleting records', async () => {
  const { service, state } = createHarness();

  await assert.rejects(service.remove(1), ConflictException);

  assert.equal(state.suppliers.has(1), true);
  assert.equal(state.deleteCalls, 0);
  assert.equal(state.purchaseCounts.get(1), 1);
});

test('deletes a supplier only when it has no purchase history', async () => {
  const { service, state } = createHarness();

  const removed = await service.remove(2);

  assert.deepEqual(removed, {
    id: 2,
    name: 'Other Supplier',
    phone: '9123456780',
    address: null,
  });
  assert.equal(state.suppliers.has(2), false);
  assert.equal(state.deleteCalls, 1);
});

test('returns not found for missing supplier records', async () => {
  const { service } = createHarness();

  await assert.rejects(service.findOne(99), NotFoundException);
  await assert.rejects(service.update(99, { name: 'Missing' }), NotFoundException);
  await assert.rejects(service.remove(99), NotFoundException);
});
