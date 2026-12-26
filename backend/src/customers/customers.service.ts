import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateCustomerDto } from './dto/create-customer.dto.js';
import { UpdateCustomerDto } from './dto/update-customer.dto.js';

type CustomerWithSales = Prisma.CustomerGetPayload<{
  include: { sales: { select: { totalAmount: true; amountPaid: true } } };
}>;

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(search?: string) {
    const query = search?.trim();
    const customers = await this.prisma.customer.findMany({
      where: query
        ? {
            OR: [
              { name: { contains: query, mode: 'insensitive' } },
              { phone: { contains: query, mode: 'insensitive' } },
            ],
          }
        : undefined,
      orderBy: { name: 'asc' },
      include: { sales: { select: { totalAmount: true, amountPaid: true } } },
    });

    return customers.map((customer) => this.toApiCustomer(customer));
  }

  async findOne(id: number) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: { sales: { select: { totalAmount: true, amountPaid: true } } },
    });
    if (!customer) throw new NotFoundException(`Customer ${id} was not found`);
    return this.toApiCustomer(customer);
  }

  async create(dto: CreateCustomerDto) {
    try {
      const customer = await this.prisma.customer.create({
        data: dto,
        include: { sales: { select: { totalAmount: true, amountPaid: true } } },
      });
      return this.toApiCustomer(customer);
    } catch (error) {
      this.throwForDuplicatePhone(error);
      throw error;
    }
  }

  async update(id: number, dto: UpdateCustomerDto) {
    try {
      const customer = await this.prisma.customer.update({
        where: { id },
        data: dto,
        include: { sales: { select: { totalAmount: true, amountPaid: true } } },
      });
      return this.toApiCustomer(customer);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException(`Customer ${id} was not found`);
      }
      this.throwForDuplicatePhone(error);
      throw error;
    }
  }

  async remove(id: number) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const customer = await tx.customer.findUnique({
            where: { id },
            include: { sales: { select: { totalAmount: true, amountPaid: true } } },
          });
          if (!customer) throw new NotFoundException(`Customer ${id} was not found`);

          if (this.getOutstandingBalance(customer).greaterThan(0)) {
            throw new ConflictException(
              'This customer has outstanding Udhar and cannot be deleted until it is settled.',
            );
          }

          await tx.customer.delete({ where: { id } });
          return { id: customer.id, name: customer.name };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') throw new NotFoundException(`Customer ${id} was not found`);
        if (error.code === 'P2034') {
          throw new ConflictException('Customer sales changed concurrently. Retry the deletion.');
        }
      }
      throw error;
    }
  }

  private toApiCustomer(customer: CustomerWithSales) {
    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      address: customer.address,
      outstandingBalance: this.getOutstandingBalance(customer).toString(),
      createdAt: customer.createdAt,
      updatedAt: customer.updatedAt,
    };
  }

  private getOutstandingBalance(customer: CustomerWithSales): Prisma.Decimal {
    return customer.sales.reduce((balance, sale) => {
      const pendingAmount = sale.totalAmount.minus(sale.amountPaid);
      return pendingAmount.greaterThan(0) ? balance.plus(pendingAmount) : balance;
    }, new Prisma.Decimal(0));
  }

  private throwForDuplicatePhone(error: unknown): void {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
      return;
    }

    const target = error.meta?.target;
    const fields = Array.isArray(target) ? target : [target];
    if (fields.some((field) => typeof field === 'string' && field.includes('phone'))) {
      throw new ConflictException('A customer with this phone number already exists');
    }
  }
}
