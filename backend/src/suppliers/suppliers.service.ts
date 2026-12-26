import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateSupplierDto } from './dto/create-supplier.dto.js';
import { UpdateSupplierDto } from './dto/update-supplier.dto.js';

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.supplier.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }

  async findOne(id: number) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id } });
    if (!supplier) throw new NotFoundException(`Supplier ${id} was not found`);
    return supplier;
  }

  async create(dto: CreateSupplierDto) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          if (dto.phone) await this.ensurePhoneAvailable(tx, dto.phone);
          return tx.supplier.create({ data: dto });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      this.throwForDuplicatePhone(error);
      this.throwForConcurrentChange(error);
      throw error;
    }
  }

  async update(id: number, dto: UpdateSupplierDto) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const current = await tx.supplier.findUnique({
            where: { id },
            select: { id: true },
          });
          if (!current) throw new NotFoundException(`Supplier ${id} was not found`);

          if (dto.phone) await this.ensurePhoneAvailable(tx, dto.phone, id);
          return tx.supplier.update({ where: { id }, data: dto });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException(`Supplier ${id} was not found`);
      }
      this.throwForDuplicatePhone(error);
      this.throwForConcurrentChange(error);
      throw error;
    }
  }

  async remove(id: number) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const supplier = await tx.supplier.findUnique({
            where: { id },
            select: { id: true, name: true },
          });
          if (!supplier) throw new NotFoundException(`Supplier ${id} was not found`);

          const purchaseCount = await tx.purchase.count({ where: { supplierId: id } });
          if (purchaseCount > 0) {
            throw new ConflictException(
              'This supplier has purchase history and cannot be deleted.',
            );
          }

          await tx.supplier.delete({ where: { id } });
          return supplier;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') throw new NotFoundException(`Supplier ${id} was not found`);
        if (error.code === 'P2003') {
          throw new ConflictException(
            'This supplier has purchase history and cannot be deleted.',
          );
        }
      }
      this.throwForConcurrentChange(error);
      throw error;
    }
  }

  private async ensurePhoneAvailable(
    tx: Prisma.TransactionClient,
    phone: string,
    excludeSupplierId?: number,
  ): Promise<void> {
    const existing = await tx.supplier.findFirst({
      where: {
        phone,
        ...(excludeSupplierId === undefined ? {} : { id: { not: excludeSupplierId } }),
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('A supplier with this phone number already exists.');
    }
  }

  private throwForDuplicatePhone(error: unknown): void {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
      return;
    }

    const target = error.meta?.target;
    const fields = Array.isArray(target) ? target : [target];
    if (fields.some((field) => typeof field === 'string' && field.includes('phone'))) {
      throw new ConflictException('A supplier with this phone number already exists.');
    }
  }

  private throwForConcurrentChange(error: unknown): void {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      throw new ConflictException('Supplier data changed concurrently. Refresh and retry.');
    }
  }
}
