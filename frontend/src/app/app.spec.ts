import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render the dashboard title', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('KiranaAI');
  });

  it('should expose an accessible theme toggle that switches the document theme', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const toggle = compiled.querySelector<HTMLButtonElement>('[data-testid="theme-toggle"]');
    expect(toggle).not.toBeNull();
    expect(toggle?.getAttribute('aria-label')).toMatch(/^Switch to (light|dark) mode$/);

    const previousTheme = document.documentElement.getAttribute('data-theme');
    toggle?.click();
    fixture.detectChanges();

    const expectedTheme = previousTheme === 'dark' ? 'light' : 'dark';
    expect(document.documentElement.getAttribute('data-theme')).toBe(expectedTheme);
    expect(toggle?.getAttribute('aria-pressed')).toBe(String(expectedTheme === 'dark'));
  });

  it('should define each requested workspace route', () => {
    const routePaths = routes
      .filter((route) => route.path && !route.redirectTo && route.path !== '**')
      .map((route) => route.path);

    expect(routePaths).toEqual([
      'dashboard',
      'products',
      'inventory',
      'sales',
      'purchases',
      'suppliers',
      'customers',
      'reports',
      'ai-assistant',
      'settings',
    ]);
  });
});
