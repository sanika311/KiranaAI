import { Component, HostListener, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { ProductCatalogService } from './products/product-catalog.service';
import { Product } from './products/product.model';
import { ThemeService } from './theme.service';

@Component({
  selector: 'app-root',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatSidenavModule,
    MatToolbarModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly router = inject(Router);
  private readonly catalog = inject(ProductCatalogService);
  protected readonly themeService = inject(ThemeService);
  protected readonly title = signal('KiranaAI');
  protected readonly sidebarExpanded = signal(true);
  protected readonly mobileSidebarOpen = signal(false);
  protected readonly mobileViewport = signal(typeof window !== 'undefined' && window.innerWidth <= 760);
  protected readonly searchOpen = signal(false);
  protected readonly searchQuery = signal('');
  protected readonly notificationsOpen = signal(false);
  protected readonly notificationsRead = signal(false);
  protected readonly profileOpen = signal(false);
  protected readonly currentPage = signal('Dashboard');
  protected readonly menuOptions = { exact: true };

  protected readonly menuItems = [
    { label: 'Dashboard', icon: 'dashboard', route: '/dashboard' },
    { label: 'Products', icon: 'inventory_2', route: '/products' },
    { label: 'Inventory', icon: 'warehouse', route: '/inventory' },
    { label: 'Sales', icon: 'point_of_sale', route: '/sales' },
    { label: 'Purchases', icon: 'shopping_cart', route: '/purchases' },
    { label: 'Suppliers', icon: 'local_shipping', route: '/suppliers' },
    { label: 'Customers & Khata', icon: 'people', route: '/customers' },
    { label: 'Reports', icon: 'analytics', route: '/reports' },
    { label: 'AI Assistant', icon: 'smart_toy', route: '/ai-assistant' },
    { label: 'Settings', icon: 'settings', route: '/settings' },
  ];

  protected readonly notifications: {
    icon: string;
    tone: string;
    title: string;
    detail: string;
    route: string;
  }[] = [];

  constructor() {
    this.updatePageTitle(this.router.url);
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.updatePageTitle(event.urlAfterRedirects);
        if (this.mobileViewport()) this.mobileSidebarOpen.set(false);
      }
    });
  }

  protected searchResults(): Product[] {
    const query = this.searchQuery().trim().toLowerCase();
    if (!query) return [];
    return this.catalog.products()
      .filter((product) => product.name.toLowerCase().includes(query) || product.sku.toLowerCase().includes(query))
      .slice(0, 6);
  }

  protected toggleSidebar(): void {
    if (this.mobileViewport()) {
      this.mobileSidebarOpen.update((open) => !open);
    } else {
      this.sidebarExpanded.update((expanded) => !expanded);
    }
  }

  protected toggleTheme(): void {
    this.themeService.toggleTheme();
  }

  protected onSidebarOpenedChange(opened: boolean): void {
    if (this.mobileViewport()) this.mobileSidebarOpen.set(opened);
  }

  protected toggleSearch(): void {
    this.searchOpen.update((open) => !open);
    this.notificationsOpen.set(false);
    this.profileOpen.set(false);
    if (!this.searchOpen()) this.searchQuery.set('');
  }

  protected toggleNotifications(): void {
    this.notificationsOpen.update((open) => !open);
    this.searchOpen.set(false);
    this.profileOpen.set(false);
    if (this.notificationsOpen()) this.notificationsRead.set(true);
  }

  protected closeHeaderPanels(): void {
    this.searchOpen.set(false);
    this.notificationsOpen.set(false);
    this.profileOpen.set(false);
  }

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    if (!(event.target instanceof Element) || !event.target.closest('.topbar-actions')) {
      this.closeHeaderPanels();
    }
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.closeHeaderPanels();
    if (this.mobileViewport()) this.mobileSidebarOpen.set(false);
  }

  protected toggleProfile(): void {
    this.profileOpen.update((open) => !open);
    this.searchOpen.set(false);
    this.notificationsOpen.set(false);
  }

  protected logout(): void {
    this.profileOpen.set(false);
    if (window.confirm('Log out of this session?')) {
      window.alert('You have been logged out.');
    }
  }

  @HostListener('window:resize')
  protected onResize(): void {
    const isMobile = window.innerWidth <= 760;
    if (isMobile !== this.mobileViewport()) {
      this.mobileViewport.set(isMobile);
      this.mobileSidebarOpen.set(false);
    }
  }

  private updatePageTitle(url: string): void {
    const route = url.split('?')[0];
    this.currentPage.set(this.menuItems.find((item) => item.route === route)?.label ?? 'Dashboard');
  }
}
