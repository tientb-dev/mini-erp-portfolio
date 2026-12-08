import { IsQuantity } from "./quantity";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsInt, IsNotEmpty, IsOptional, IsPositive, IsString, Matches, MaxLength, ValidateIf } from "class-validator";

export class ProductChangeDto {
  @ApiProperty({ type: Number, nullable: true })
  @ValidateIf((change: ProductChangeDto) => change.fromProductId !== null)
  @IsInt() @IsPositive() fromProductId!: number | null;

  @ApiProperty() @IsInt() @IsPositive() productId!: number;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(2000) reason!: string;
}

/** A line created from a source document line (PO from PR, GRR from PO, ...). */
export class SourceLineDto {
  @ApiPropertyOptional({ description: "Existing line id when editing; omit for a new line" }) @IsOptional() @IsInt() id?: number;
  @ApiProperty() @IsInt() sourceLineId!: number;
  @ApiProperty({ description: "QTY-001: positive, ≤ 2 decimals" }) @IsQuantity() quantity!: number;
}

export class SubmitDto {
  @ApiProperty() @IsInt() approverId!: number;
}

export class ReasonDto {
  @ApiProperty() @IsString() @IsNotEmpty() reason!: string;
}

export class CodeNameDto {
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(50) code!: string;
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(300) name!: string;
}

/** Cancel: reason optional for DRAFT/REJECTED, required by the service for APPROVED documents. */
export class OptionalReasonDto {
  @ApiPropertyOptional() @IsOptional() @IsString() reason?: string;
}
