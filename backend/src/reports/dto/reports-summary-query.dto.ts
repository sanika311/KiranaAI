import { IsIn, IsOptional } from 'class-validator';

export type ReportsPeriod = '7d' | '30d' | '12m';

export class ReportsSummaryQueryDto {
  @IsOptional()
  @IsIn(['7d', '30d', '12m'])
  period: ReportsPeriod = '30d';
}
