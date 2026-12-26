import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

const trimText = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const trimOptionalText = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() || null : value;

export class UpdateCustomerDto {
  @Transform(trimText)
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name?: string;

  @Transform(trimOptionalText)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @Transform(trimOptionalText)
  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string | null;
}
