export interface AssistantSource {
  name: string;
  asOf?: string;
  periodStart?: string;
  periodEndExclusive?: string;
}

export interface AssistantChatResponse {
  answer: string;
  sources: AssistantSource[];
  warnings: string[];
  dataUsed: boolean;
}
