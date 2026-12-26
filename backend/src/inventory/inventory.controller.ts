import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { InventoryTransactionsQueryDto } from './dto/inventory-transactions-query.dto.js';
import { InventoryService } from './inventory.service.js';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get('summary')
  getSummary() {
    return this.inventory.getSummary();
  }

  @Get('transactions')
  getTransactions(@Query() query: InventoryTransactionsQueryDto) {
    return this.inventory.getTransactions(query);
  }

  @Get('products/:id')
  getProductStock(@Param('id', ParseIntPipe) id: number) {
    return this.inventory.getProductStock(id);
  }
}
