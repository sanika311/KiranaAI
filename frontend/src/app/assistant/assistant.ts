import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { AssistantApiService } from './assistant-api.service';
import { AssistantSource } from './assistant.model';

interface AssistantMessage {
  id: number;
  role: 'assistant' | 'user';
  text: string;
  sources?: AssistantSource[];
  warnings?: string[];
  dataUsed?: boolean;
}

@Component({
  selector: 'app-assistant-page',
  standalone: true,
  imports: [DatePipe, FormsModule, MatButtonModule, MatCardModule, MatIconModule],
  templateUrl: './assistant.html',
  styleUrl: './assistant.scss',
})
export class AssistantPage {
  private readonly assistantApi = inject(AssistantApiService);
  private readonly destroyRef = inject(DestroyRef);
  private nextMessageId = 1;

  protected readonly draft = signal('');
  protected readonly isLoading = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly lastQuestion = signal<string | null>(null);
  protected readonly messages = signal<AssistantMessage[]>([
    {
      id: 0,
      role: 'assistant',
      text: 'Hello! Ask about your shop and I will use available KiranaAI records when relevant. I can only read data; I cannot change products, sales, purchases, customers, or inventory.',
    },
  ]);

  protected sendMessage(): void {
    const question = this.draft().trim();
    if (!question || this.isLoading()) return;
    this.draft.set('');
    this.lastQuestion.set(question);
    this.messages.update((messages) => [
      ...messages,
      { id: this.nextMessageId++, role: 'user', text: question },
    ]);
    this.requestAnswer(question);
  }

  protected retryLast(): void {
    const question = this.lastQuestion();
    if (!question || this.isLoading()) return;
    this.requestAnswer(question);
  }

  protected useSuggestion(question: string): void {
    if (this.isLoading()) return;
    this.draft.set(question);
    this.sendMessage();
  }

  private requestAnswer(question: string): void {
    this.errorMessage.set(null);
    this.isLoading.set(true);
    this.assistantApi
      .chat(question)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.messages.update((messages) => [
            ...messages,
            {
              id: this.nextMessageId++,
              role: 'assistant',
              text: response.answer,
              sources: response.sources,
              warnings: response.warnings,
              dataUsed: response.dataUsed,
            },
          ]);
          this.isLoading.set(false);
        },
        error: (error: unknown) => {
          console.error('Failed to get an Assistant response.', error);
          this.errorMessage.set(this.getErrorMessage(error));
          this.isLoading.set(false);
        },
      });
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse && error.status === 0) {
      return 'Could not reach the local KiranaAI backend. Check that it is running and try again.';
    }
    if (error instanceof HttpErrorResponse && error.status === 403) {
      return 'The Assistant endpoint is restricted to local access until authentication is enabled.';
    }
    return 'The Assistant could not answer right now. Please try again.';
  }
}
