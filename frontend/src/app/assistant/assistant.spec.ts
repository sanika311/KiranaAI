import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { of, Subject } from 'rxjs';
import { AssistantApiService } from './assistant-api.service';
import { AssistantChatResponse } from './assistant.model';
import { AssistantPage } from './assistant';

const response: AssistantChatResponse = {
  answer: 'Sales total ₹1,250 for the selected period.',
  sources: [{
    name: 'Reports summary',
    periodStart: '2026-12-15T18:30:00.000Z',
    periodEndExclusive: '2026-12-22T18:30:00.000Z',
  }],
  warnings: ['Gross profit excludes one item without a historical cost snapshot.'],
  dataUsed: true,
};

describe('AssistantPage', () => {
  let assistantApi: { chat: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    assistantApi = { chat: vi.fn(() => of(response)) };
    await TestBed.configureTestingModule({
      imports: [AssistantPage],
      providers: [{ provide: AssistantApiService, useValue: assistantApi }],
    }).compileComponents();
  });

  it('sends a question and displays the actual answer, source, and data warning', async () => {
    const fixture = TestBed.createComponent(AssistantPage);
    fixture.detectChanges();

    fixture.debugElement
      .query(By.css('[data-testid="assistant-input"]'))
      .triggerEventHandler('ngModelChange', 'Summarize this week');
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-testid="assistant-send"]').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(assistantApi.chat).toHaveBeenCalledWith('Summarize this week');
    expect(fixture.nativeElement.textContent).toContain(response.answer);
    expect(fixture.nativeElement.textContent).toContain('Reports summary');
    expect(fixture.nativeElement.textContent).toContain('historical cost snapshot');
    expect(fixture.nativeElement.textContent).not.toContain('DEMO');
  });

  it('shows loading and a retry action when the backend request fails', async () => {
    const pendingResponse = new Subject<AssistantChatResponse>();
    assistantApi.chat.mockReturnValue(pendingResponse.asObservable());
    const fixture = TestBed.createComponent(AssistantPage);
    fixture.detectChanges();

    fixture.debugElement
      .query(By.css('[data-testid="assistant-input"]'))
      .triggerEventHandler('ngModelChange', 'Which products are low in stock?');
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-testid="assistant-send"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Checking available shop data');

    pendingResponse.error(new HttpErrorResponse({ status: 0 }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Could not reach the local KiranaAI backend');

    assistantApi.chat.mockReturnValue(of(response));
    const buttons = fixture.nativeElement.querySelectorAll(
      'button',
    ) as NodeListOf<HTMLButtonElement>;
    const retryButton = Array.from(buttons).find((button) =>
      button.textContent?.includes('Retry'),
    );
    expect(retryButton).toBeDefined();
    retryButton!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(assistantApi.chat).toHaveBeenCalledTimes(2);
    expect(assistantApi.chat).toHaveBeenLastCalledWith('Which products are low in stock?');
    expect(fixture.nativeElement.textContent).toContain(response.answer);
  });

  it('does not send an empty question', () => {
    const fixture = TestBed.createComponent(AssistantPage);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-testid="assistant-send"]').click();
    expect(assistantApi.chat).not.toHaveBeenCalled();
  });
});
