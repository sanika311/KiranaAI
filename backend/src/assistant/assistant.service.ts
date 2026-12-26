import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { AssistantDataService } from './assistant-data.service.js';
import { ASSISTANT_GEMINI_GATEWAY } from './assistant.types.js';
import type {
  AssistantDataResult,
  AssistantFunctionCall,
  AssistantFunctionResult,
  AssistantFunctionTool,
  AssistantGeminiGateway,
  AssistantSource,
} from './assistant.types.js';

const MAX_FUNCTION_CALLS = 3;

const ASSISTANT_TOOLS: AssistantFunctionTool[] = [
  {
    type: 'function',
    name: 'get_sales_summary',
    description: 'Read sales totals, transaction count, growth, average order value and historical-snapshot gross profit for a period.',
    parameters: {
      type: 'object',
      properties: { period: { type: 'string', enum: ['7d', '30d', '12m'] } },
      required: ['period'],
    },
  },
  {
    type: 'function',
    name: 'get_inventory_summary',
    description: 'Read aggregate active, low-stock, out-of-stock and estimated inventory-value metrics.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'get_low_stock_products',
    description: 'Read up to ten active products at or below their minimum stock level, including out-of-stock products.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'get_product_details',
    description: 'Find active products by product name or SKU and return their selling price and current stock.',
    parameters: {
      type: 'object',
      properties: { searchTerm: { type: 'string' } },
      required: ['searchTerm'],
    },
  },
  {
    type: 'function',
    name: 'get_top_selling_products',
    description: 'Read up to ten top-selling products for a supported period.',
    parameters: {
      type: 'object',
      properties: { period: { type: 'string', enum: ['7d', '30d', '12m'] } },
      required: ['period'],
    },
  },
  {
    type: 'function',
    name: 'get_purchase_summary',
    description: 'Read purchase count, amount, paid amount and pending amount for a supported period.',
    parameters: {
      type: 'object',
      properties: { period: { type: 'string', enum: ['7d', '30d', '12m'] } },
      required: ['period'],
    },
  },
  {
    type: 'function',
    name: 'get_customer_credit',
    description: 'Read total outstanding customer Khata, or a customer balance by name. Never returns phone numbers or addresses.',
    parameters: {
      type: 'object',
      properties: { customerName: { type: 'string' } },
    },
  },
];

interface AssistantChatRequest {
  message: string;
}

export interface AssistantChatResponse {
  answer: string;
  sources: AssistantSource[];
  warnings: string[];
  dataUsed: boolean;
}

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);

  constructor(
    private readonly data: AssistantDataService,
    @Inject(ASSISTANT_GEMINI_GATEWAY)
    private readonly gemini: AssistantGeminiGateway,
  ) {}

  async chat(request: AssistantChatRequest): Promise<AssistantChatResponse> {
    const requestId = randomUUID();
    const totalStartedAt = performance.now();
    this.logger.log(JSON.stringify({ event: 'assistant.request.received', requestId }));

    try {
      const question = await this.measureStage(requestId, 'incoming_request', () => {
        const trimmedQuestion = request.message.trim();
        if (!trimmedQuestion || trimmedQuestion.length > 1000) {
          throw new BadRequestException('Message must be between 1 and 1000 characters.');
        }
        return trimmedQuestion;
      });

      const firstTurn = await this.measureStage(
        requestId,
        'gemini_operation_selection',
        () => this.gemini.requestData(question, ASSISTANT_TOOLS, requestId),
      );
      const functionCallCount = firstTurn.functionCalls.length;
      const selectionTextPresent = firstTurn.text.trim().length > 0;
      const selectionBranch = functionCallCount === 0
        ? firstTurn.text ? 'no_calls_with_text' : 'no_calls_empty_text'
        : functionCallCount > MAX_FUNCTION_CALLS ? 'too_many_calls' : 'valid_calls';
      this.logger.log(JSON.stringify({
        event: 'assistant.operation_selection',
        requestId,
        functionCallCount,
        selectionTextPresent,
        branch: selectionBranch,
      }));

      if (firstTurn.functionCalls.length === 0) {
        this.logSkippedStage(requestId, 'data_operation_execution');
        this.logSkippedStage(requestId, 'gemini_final_answer');
        if (!firstTurn.text) {
          throw new ServiceUnavailableException('The AI Assistant returned an empty response.');
        }
        return {
          answer: firstTurn.text,
          sources: [],
          warnings: ['No KiranaAI database data was used for this answer.'],
          dataUsed: false,
        };
      }

      if (firstTurn.functionCalls.length > MAX_FUNCTION_CALLS) {
        this.logSkippedStage(requestId, 'data_operation_execution');
        this.logSkippedStage(requestId, 'gemini_final_answer');
        throw new BadRequestException('The requested data operation limit was exceeded.');
      }

      const results = await this.measureStage(
        requestId,
        'data_operation_execution',
        () => Promise.all(
          firstTurn.functionCalls.map((call) => this.executeFunction(call)),
        ),
      );
      const answer = await this.measureStage(
        requestId,
        'gemini_final_answer',
        () => this.gemini.answerWithData(
          question,
          results.map((entry) => entry.functionResult),
          requestId,
        ),
      );
      if (!answer) {
        throw new ServiceUnavailableException('The AI Assistant returned an empty response.');
      }

      const sources = this.uniqueSources(results.flatMap((entry) => entry.source ? [entry.source] : []));
      const warnings = [...new Set(results.flatMap((entry) => entry.warnings))];
      return { answer, sources, warnings, dataUsed: sources.length > 0 };
    } finally {
      this.logStage(requestId, 'total_request', performance.now() - totalStartedAt, 'complete');
    }
  }

  private async measureStage<T>(
    requestId: string,
    stage: string,
    operation: () => T | Promise<T>,
  ): Promise<T> {
    const startedAt = performance.now();
    let outcome: 'success' | 'failure' = 'success';
    try {
      return await operation();
    } catch (error) {
      outcome = 'failure';
      throw error;
    } finally {
      this.logStage(requestId, stage, performance.now() - startedAt, outcome);
    }
  }

  private logSkippedStage(requestId: string, stage: string): void {
    this.logStage(requestId, stage, 0, 'skipped');
  }

  private logStage(
    requestId: string,
    stage: string,
    durationMs: number,
    outcome: 'success' | 'failure' | 'skipped' | 'complete',
  ): void {
    this.logger.log(JSON.stringify({
      event: 'assistant.stage',
      requestId,
      stage,
      durationMs: Math.round(durationMs),
      outcome,
    }));
  }

  private async executeFunction(call: AssistantFunctionCall): Promise<{
    functionResult: AssistantFunctionResult;
    source?: AssistantSource;
    warnings: string[];
  }> {
    try {
      const result: AssistantDataResult | null = await this.data.execute(call.name, call.arguments);
      if (!result) {
        return {
          functionResult: {
            callId: call.id,
            name: call.name,
            result: { error: 'This data operation is not available.' },
          },
          warnings: ['A requested data operation was unavailable.'],
        };
      }
      return {
        functionResult: {
          callId: call.id,
          name: call.name,
          result: { source: result.source, data: result.data, warnings: result.warnings },
        },
        source: result.source,
        warnings: result.warnings,
      };
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      return {
        functionResult: {
          callId: call.id,
          name: call.name,
          result: { error: 'The requested data parameters were invalid.' },
        },
        warnings: ['Some requested data could not be retrieved.'],
      };
    }
  }

  private uniqueSources(sources: AssistantSource[]): AssistantSource[] {
    const seen = new Set<string>();
    return sources.filter((source) => {
      const key = `${source.name}:${source.periodStart ?? source.asOf ?? ''}:${source.periodEndExclusive ?? ''}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
}
