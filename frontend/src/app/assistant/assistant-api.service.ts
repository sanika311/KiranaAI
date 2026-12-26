import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { AssistantChatResponse } from './assistant.model';

@Injectable({ providedIn: 'root' })
export class AssistantApiService {
  private readonly http = inject(HttpClient);
  private readonly assistantUrl = 'http://localhost:3000/assistant/chat';

  chat(message: string): Observable<AssistantChatResponse> {
    return this.http
      .post<AssistantChatResponse>(this.assistantUrl, { message })
      .pipe(map((response) => this.validateResponse(response)));
  }

  private validateResponse(response: AssistantChatResponse): AssistantChatResponse {
    if (
      typeof response?.answer !== 'string' ||
      !Array.isArray(response.sources) ||
      response.sources.some((source) => typeof source?.name !== 'string') ||
      !Array.isArray(response.warnings) ||
      response.warnings.some((warning) => typeof warning !== 'string') ||
      typeof response.dataUsed !== 'boolean'
    ) {
      throw new Error('The Assistant backend returned an invalid response.');
    }

    return response;
  }
}
