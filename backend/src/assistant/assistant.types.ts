export interface AssistantFunctionTool {
  type: 'function';
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface AssistantFunctionCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface AssistantModelTurn {
  text: string;
  functionCalls: AssistantFunctionCall[];
}

export interface AssistantSource {
  name: string;
  asOf?: string;
  periodStart?: string;
  periodEndExclusive?: string;
}

export interface AssistantDataResult {
  source: AssistantSource;
  data: Record<string, unknown>;
  warnings: string[];
}

export interface AssistantFunctionResult {
  callId: string;
  name: string;
  result: Record<string, unknown>;
}

export interface AssistantGeminiGateway {
  requestData(
    question: string,
    tools: AssistantFunctionTool[],
    requestId: string,
  ): Promise<AssistantModelTurn>;
  answerWithData(
    question: string,
    results: AssistantFunctionResult[],
    requestId: string,
  ): Promise<string>;
}

export const ASSISTANT_GEMINI_GATEWAY = Symbol('ASSISTANT_GEMINI_GATEWAY');
