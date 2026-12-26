import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateSaleDto } from './dto/create-sale.dto.js';

type SaleWithDetails = Prisma.SaleGetPayload<{
  include: { customer: true; items: { include: { product: true } } };
}>;

interface PreparedSaleItem {
  productId: number;
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  costPriceAtSale: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
}

@Injectable()
export class SalesService {
  private readonly maxMoney = new Prisma.Decimal('9999999999.99');

  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    const sales = await this.prisma.sale.findMany({
      orderBy: [{ saleDate: 'desc' }, { id: 'desc' }],
      include: { customer: true, items: { include: { product: true } } },
    });
    return sales.map((sale) => this.toApiSale(sale));
  }

  async findOne(id: number) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: { customer: true, items: { include: { product: true } } },
    });
    if (!sale) throw new NotFoundException(`Sale ${id} was not found`);
    return this.toApiSale(sale);
  }

  async create(dto: CreateSaleDto) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          if (dto.customerId != null) {
            const customer = await tx.customer.findUnique({
              where: { id: dto.customerId },
              select: { id: true },
            });
            if (!customer) throw new NotFoundException(`Customer ${dto.customerId} was not found`);
          }

          const productIds = [...new Set(dto.items.map((item) => item.productId))];
          const products = await tx.product.findMany({
            where: { id: { in: productIds } },
            select: {
              id: true,
              name: true,
              isActive: true,
              stockQuantity: true,
              sellingPrice: true,
              costPrice: true,
            },
          });
          const productsById = new Map(products.map((product) => [product.id, product]));
          const quantitiesByProduct = new Map<number, Prisma.Decimal>();

          for (const item of dto.items) {
            const quantity = new Prisma.Decimal(item.quantity);
            quantitiesByProduct.set(
              item.productId,
              (quantitiesByProduct.get(item.productId) ?? new Prisma.Decimal(0)).plus(quantity),
            );
          }

          for (const [productId, quantity] of quantitiesByProduct) {
            const product = productsById.get(productId);
            if (!product) throw new NotFoundException(`Product ${productId} was not found`);
            if (!product.isActive) {
              throw new BadRequestException(`${product.name} is archived and cannot be sold`);
            }
            if (product.stockQuantity.lessThan(quantity)) {
              throw new ConflictException(`Insufficient stock for ${product.name}`);
            }
          }

          const saleItems: PreparedSaleItem[] = dto.items.map((item) => {
            const product = productsById.get(item.productId);
            if (!product) throw new NotFoundException(`Product ${item.productId} was not found`);
            const quantity = new Prisma.Decimal(item.quantity);
            const unitPrice = product.sellingPrice;
            const costPriceAtSale = product.costPrice;
            const lineTotal = unitPrice
              .mul(quantity)
              .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
            if (lineTotal.greaterThan(this.maxMoney)) {
              throw new BadRequestException('A sale line exceeds the supported amount');
            }
            return { productId: product.id, quantity, unitPrice, costPriceAtSale, lineTotal };
          });

          const totalAmount = saleItems.reduce(
            (total, item) => total.plus(item.lineTotal),
            new Prisma.Decimal(0),
          );
          if (totalAmount.greaterThan(this.maxMoney)) {
            throw new BadRequestException('The sale total exceeds the supported amount');
          }

          const amountPaid = new Prisma.Decimal(dto.amountPaid ?? 0);
          if (amountPaid.greaterThan(totalAmount)) {
            throw new BadRequestException('Amount paid cannot exceed the sale total');
          }

          const sale = await tx.sale.create({
            data: {
              customerId: dto.customerId ?? null,
              totalAmount,
              amountPaid,
              items: {
                create: saleItems.map((item) => ({
                  productId: item.productId,
                  quantity: item.quantity,
                  unitPrice: item.unitPrice,
                  costPriceAtSale: item.costPriceAtSale,
                  lineTotal: item.lineTotal,
                })),
              },
            },
            include: { customer: true, items: { include: { product: true } } },
          });

          for (const [productId, quantity] of quantitiesByProduct) {
            const product = productsById.get(productId);
            if (!product) throw new NotFoundException(`Product ${productId} was not found`);
            const updated = await tx.product.updateMany({
              where: {
                id: productId,
                isActive: true,
                stockQuantity: { gte: quantity },
              },
              data: { stockQuantity: { decrement: quantity } },
            });
            if (updated.count !== 1) {
              throw new ConflictException(`Insufficient stock for ${product.name}; refresh and retry`);
            }

            await tx.inventoryTransaction.create({
              data: {
                productId,
                type: 'SALE_OUT',
                quantity,
                saleId: sale.id,
                note: `Sale ${sale.id}`,
              },
            });
          }

          return this.toApiSale(sale);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException('Stock changed during this sale. Refresh and try again.');
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new ConflictException('A product or customer changed while recording the sale. Refresh and retry.');
      }
      throw error;
    }
  }

  private toApiSale(sale: SaleWithDetails) {
    const pendingAmount = sale.totalAmount.minus(sale.amountPaid);
    return {
      id: sale.id,
      customerId: sale.customerId,
      customerName: sale.customer?.name ?? 'Walk-in Customer',
      saleDate: sale.saleDate,
      totalAmount: sale.totalAmount.toString(),
      amountPaid: sale.amountPaid.toString(),
      pendingAmount: pendingAmount.greaterThan(0) ? pendingAmount.toString() : '0',
      items: sale.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productName: item.product.name,
        quantity: item.quantity.toNumber(),
        unitPrice: item.unitPrice.toString(),
        lineTotal: item.lineTotal.toString(),
      })),
    };
  }
}
