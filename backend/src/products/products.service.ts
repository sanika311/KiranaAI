import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';

type ProductWithCategory = Prisma.ProductGetPayload<{
  include: { category: true };
}>;

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(search?: string, isActive = true) {
    const query = search?.trim();
    const products = await this.prisma.product.findMany({
      where: {
        isActive,
        ...(query
          ? {
              OR: [
                { name: { contains: query, mode: 'insensitive' } },
                { sku: { contains: query, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { id: 'asc' },
      include: { category: true },
    });
    return products.map((product) => this.toApiProduct(product));
  }

  async findOne(id: number) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { category: true },
    });
    if (!product) throw new NotFoundException(`Product ${id} was not found`);
    return this.toApiProduct(product);
  }

  async create(dto: CreateProductDto) {
    const { category, stockQuantity, minimumStockLevel, ...productData } = dto;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const product = await tx.product.create({
          data: {
            ...productData,
            stockQuantity: new Prisma.Decimal(stockQuantity),
            minimumStockLevel: new Prisma.Decimal(minimumStockLevel),
            category: {
              connectOrCreate: {
                where: { name: category },
                create: { name: category },
              },
            },
          },
          include: { category: true },
        });

        if (product.stockQuantity.greaterThan(0)) {
          await tx.inventoryTransaction.create({
            data: {
              productId: product.id,
              type: 'ADJUSTMENT_IN',
              quantity: product.stockQuantity,
              note: 'Opening stock',
            },
          });
        }

        return this.toApiProduct(product);
      });
    } catch (error) {
      this.throwForDuplicateSku(error);
      throw error;
    }
  }

  async update(id: number, dto: UpdateProductDto) {
    const { category, stockQuantity, minimumStockLevel, ...productData } = dto;

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const current =
            stockQuantity === undefined
              ? null
              : await tx.product.findUnique({
                  where: { id },
                  select: { stockQuantity: true },
                });

          if (stockQuantity !== undefined && !current) {
            throw new NotFoundException(`Product ${id} was not found`);
          }

          const product = await tx.product.update({
            where: { id },
            data: {
              ...productData,
              ...(category === undefined
                ? {}
                : {
                    category: {
                      connectOrCreate: {
                        where: { name: category },
                        create: { name: category },
                      },
                    },
                  }),
              ...(stockQuantity === undefined
                ? {}
                : { stockQuantity: new Prisma.Decimal(stockQuantity) }),
              ...(minimumStockLevel === undefined
                ? {}
                : { minimumStockLevel: new Prisma.Decimal(minimumStockLevel) }),
            },
            include: { category: true },
          });

          if (current && stockQuantity !== undefined) {
            const change = product.stockQuantity.minus(current.stockQuantity);

            if (!change.isZero()) {
              await tx.inventoryTransaction.create({
                data: {
                  productId: product.id,
                  type: change.greaterThan(0) ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
                  quantity: change.abs(),
                  note: 'Manual stock adjustment',
                },
              });
            }
          }

          return this.toApiProduct(product);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') throw new NotFoundException(`Product ${id} was not found`);
        if (error.code === 'P2034') {
          throw new ConflictException('Product stock changed concurrently. Retry the update.');
        }
        if (error.code === 'P2003') {
          throw new ConflictException(
            'This product is used by sales, purchases, or inventory history and cannot be deleted.',
          );
        }
      }
      this.throwForDuplicateSku(error);
      throw error;
    }
  }

  async remove(id: number) {
    try {
      const product = await this.prisma.product.delete({
        where: { id },
        include: { category: true },
      });
      return this.toApiProduct(product);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException(`Product ${id} was not found`);
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new ConflictException(
          'This product is used by sales, purchases, or inventory history and cannot be deleted.',
        );
      }
      throw error;
    }
  }

  async deactivate(id: number) {
    return this.setActive(id, false);
  }

  async reactivate(id: number) {
    return this.setActive(id, true);
  }

  private async setActive(id: number, isActive: boolean) {
    try {
      const product = await this.prisma.product.update({
        where: { id },
        data: { isActive },
        include: { category: true },
      });
      return this.toApiProduct(product);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException(`Product ${id} was not found`);
      }
      throw error;
    }
  }

  private toApiProduct(product: ProductWithCategory) {
    return {
      id: product.id,
      name: product.name,
      sku: product.sku,
      isActive: product.isActive,
      category: product.category.name,
      unit: product.unit,
      costPrice: product.costPrice,
      sellingPrice: product.sellingPrice,
      stockQuantity: product.stockQuantity.toNumber(),
      minimumStockLevel: product.minimumStockLevel.toNumber(),
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }

  private throwForDuplicateSku(error: unknown): void {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
      return;
    }

    const target = error.meta?.target;
    const fields = Array.isArray(target) ? target : [target];
    if (fields.some((field) => typeof field === 'string' && field.includes('sku'))) {
      throw new ConflictException('A product with this SKU already exists');
    }
  }
}
