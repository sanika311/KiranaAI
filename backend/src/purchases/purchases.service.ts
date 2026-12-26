import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreatePurchaseDto } from './dto/create-purchase.dto.js';

type PurchaseWithDetails = Prisma.PurchaseGetPayload<{
  include: { supplier: true; items: { include: { product: true } } };
}>;

interface PreparedPurchaseItem {
  productId: number;
  quantity: Prisma.Decimal;
  unitCost: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
}

@Injectable()
export class PurchasesService {
  private readonly maxMoney = new Prisma.Decimal('9999999999.99');
  private readonly maxStock = new Prisma.Decimal('9999999.999');

  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    const purchases = await this.prisma.purchase.findMany({
      orderBy: [{ purchaseDate: 'desc' }, { id: 'desc' }],
      include: { supplier: true, items: { include: { product: true } } },
    });
    return purchases.map((purchase) => this.toApiPurchase(purchase));
  }

  async findOne(id: number) {
    const purchase = await this.prisma.purchase.findUnique({
      where: { id },
      include: { supplier: true, items: { include: { product: true } } },
    });
    if (!purchase) throw new NotFoundException(`Purchase ${id} was not found`);
    return this.toApiPurchase(purchase);
  }

  async create(dto: CreatePurchaseDto, idempotencyKey: string) {
    const requestHash = this.hashRequest(dto);
    const existingPurchase = await this.findIdempotentPurchase(idempotencyKey, requestHash);
    if (existingPurchase) return existingPurchase;

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const supplier = await tx.supplier.findUnique({
            where: { id: dto.supplierId },
            select: { id: true },
          });
          if (!supplier) {
            throw new NotFoundException(`Supplier ${dto.supplierId} was not found`);
          }

          const productIds = [...new Set(dto.items.map((item) => item.productId))];
          if (productIds.length !== dto.items.length) {
            throw new BadRequestException('Each product can only be added once per purchase.');
          }

          const products = await tx.product.findMany({
            where: { id: { in: productIds } },
            select: { id: true, name: true, isActive: true, stockQuantity: true },
          });
          const productsById = new Map(products.map((product) => [product.id, product]));
          const quantitiesByProduct = new Map<number, Prisma.Decimal>();
          const latestCostsByProduct = new Map<number, Prisma.Decimal>();

          for (const item of dto.items) {
            const product = productsById.get(item.productId);
            if (!product) throw new NotFoundException(`Product ${item.productId} was not found`);
            if (!product.isActive) {
              throw new BadRequestException(`Inactive product ${item.productId} cannot be purchased`);
            }

            const quantity = new Prisma.Decimal(item.quantity);
            quantitiesByProduct.set(
              item.productId,
              (quantitiesByProduct.get(item.productId) ?? new Prisma.Decimal(0)).plus(quantity),
            );
            latestCostsByProduct.set(item.productId, new Prisma.Decimal(item.unitCost));
          }

          const purchaseItems: PreparedPurchaseItem[] = dto.items.map((item) => {
            const quantity = new Prisma.Decimal(item.quantity);
            const unitCost = new Prisma.Decimal(item.unitCost);
            const lineTotal = unitCost
              .mul(quantity)
              .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
            if (lineTotal.greaterThan(this.maxMoney)) {
              throw new BadRequestException('A purchase line exceeds the supported amount');
            }
            return { productId: item.productId, quantity, unitCost, lineTotal };
          });

          const totalAmount = purchaseItems.reduce(
            (total, item) => total.plus(item.lineTotal),
            new Prisma.Decimal(0),
          );
          if (totalAmount.greaterThan(this.maxMoney)) {
            throw new BadRequestException('The purchase total exceeds the supported amount');
          }

          const amountPaid = new Prisma.Decimal(dto.amountPaid ?? 0);
          if (amountPaid.greaterThan(totalAmount)) {
            throw new BadRequestException('Amount paid cannot exceed the purchase total');
          }

          for (const [productId, quantity] of quantitiesByProduct) {
            const product = productsById.get(productId);
            const latestCost = latestCostsByProduct.get(productId);
            if (!product || !latestCost) {
              throw new NotFoundException(`Product ${productId} was not found`);
            }
            if (product.stockQuantity.plus(quantity).greaterThan(this.maxStock)) {
              throw new BadRequestException(
                `The purchase would exceed the supported stock quantity for ${product.name}`,
              );
            }
          }

          const purchase = await tx.purchase.create({
            data: {
              idempotencyKey,
              requestHash,
              supplierId: dto.supplierId,
              ...(dto.purchaseDate == null ? {} : { purchaseDate: new Date(dto.purchaseDate) }),
              totalAmount,
              amountPaid,
              items: {
                create: purchaseItems.map((item) => ({
                  productId: item.productId,
                  quantity: item.quantity,
                  unitCost: item.unitCost,
                  lineTotal: item.lineTotal,
                })),
              },
            },
            include: { supplier: true, items: { include: { product: true } } },
          });

          for (const [productId, quantity] of quantitiesByProduct) {
            const latestCost = latestCostsByProduct.get(productId);
            if (!latestCost) throw new NotFoundException(`Product ${productId} was not found`);

            const latestExistingPurchase = await tx.purchase.findFirst({
              where: {
                id: { not: purchase.id },
                items: { some: { productId } },
              },
              orderBy: [{ purchaseDate: 'desc' }, { id: 'desc' }],
              select: { id: true, purchaseDate: true },
            });
            const isChronologicallyLatest =
              latestExistingPurchase === null ||
              purchase.purchaseDate > latestExistingPurchase.purchaseDate ||
              (purchase.purchaseDate.getTime() === latestExistingPurchase.purchaseDate.getTime() &&
                purchase.id > latestExistingPurchase.id);

            await tx.product.update({
              where: { id: productId },
              data: {
                stockQuantity: { increment: quantity },
                ...(isChronologicallyLatest ? { costPrice: latestCost } : {}),
              },
            });

            await tx.inventoryTransaction.create({
              data: {
                productId,
                type: 'PURCHASE_IN',
                quantity,
                purchaseId: purchase.id,
                note: `Purchase ${purchase.id}`,
              },
            });
          }

          return this.toApiPurchase(purchase);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002' && this.isIdempotencyKeyConflict(error)) {
          const purchase = await this.findIdempotentPurchase(idempotencyKey, requestHash);
          if (purchase) return purchase;
        }
        if (error.code === 'P2034') {
          const purchase = await this.findIdempotentPurchase(idempotencyKey, requestHash);
          if (purchase) return purchase;
          throw new ConflictException('Stock or purchase data changed concurrently. Refresh and retry.');
        }
        if (error.code === 'P2003') {
          throw new ConflictException(
            'A supplier or product changed while recording the purchase. Refresh and retry.',
          );
        }
      }
      throw error;
    }
  }

  private hashRequest(dto: CreatePurchaseDto): string {
    const normalizedRequest = {
      supplierId: dto.supplierId,
      purchaseDate: dto.purchaseDate == null ? null : new Date(dto.purchaseDate).toISOString(),
      amountPaid: new Prisma.Decimal(dto.amountPaid ?? 0).toString(),
      items: dto.items.map((item) => ({
        productId: item.productId,
        quantity: new Prisma.Decimal(item.quantity).toString(),
        unitCost: new Prisma.Decimal(item.unitCost).toString(),
      })),
    };

    return createHash('sha256').update(JSON.stringify(normalizedRequest)).digest('hex');
  }

  private async findIdempotentPurchase(idempotencyKey: string, requestHash: string) {
    const purchase = await this.prisma.purchase.findUnique({
      where: { idempotencyKey },
      include: { supplier: true, items: { include: { product: true } } },
    });
    if (!purchase) return null;
    if (purchase.requestHash !== requestHash) {
      throw new ConflictException('This idempotency key was already used for a different purchase.');
    }

    return this.toApiPurchase(purchase);
  }

  private isIdempotencyKeyConflict(error: Prisma.PrismaClientKnownRequestError): boolean {
    const target = error.meta?.target;
    const fields = Array.isArray(target) ? target : [target];
    return fields.some(
      (field) => typeof field === 'string' && field.includes('idempotencyKey'),
    );
  }

  private toApiPurchase(purchase: PurchaseWithDetails) {
    const pendingAmount = purchase.totalAmount.minus(purchase.amountPaid);
    return {
      id: purchase.id,
      supplierId: purchase.supplierId,
      supplier: {
        id: purchase.supplier.id,
        name: purchase.supplier.name,
        phone: purchase.supplier.phone,
      },
      purchaseDate: purchase.purchaseDate,
      totalAmount: purchase.totalAmount.toString(),
      amountPaid: purchase.amountPaid.toString(),
      pendingAmount: pendingAmount.greaterThan(0) ? pendingAmount.toString() : '0',
      items: purchase.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productName: item.product.name,
        sku: item.product.sku,
        quantity: item.quantity.toNumber(),
        unitCost: item.unitCost.toString(),
        lineTotal: item.lineTotal.toString(),
      })),
    };
  }
}
