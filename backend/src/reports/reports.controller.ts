import { Controller, Get, Query } from '@nestjs/common';
import { ReportsSummaryQueryDto } from './dto/reports-summary-query.dto.js';
import { ReportsService } from './reports.service.js';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('summary')
  getSummary(@Query() query: ReportsSummaryQueryDto) {
    return this.reports.getSummary(query.period);
  }
}
