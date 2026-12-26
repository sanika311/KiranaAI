import { Component, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';

type PageId = 'settings';

interface PageMeta {
  title: string;
  description: string;
  icon: string;
  demoNote: string;
}

@Component({
  selector: 'app-demo-page',
  standalone: true,
  imports: [FormsModule, MatButtonModule, MatCardModule, MatIconModule],
  templateUrl: './demo-pages.html',
  styleUrl: './demo-pages.scss',
})
export class DemoPage {
  readonly pageId = input.required<PageId>();

  protected readonly metaByPage: Record<PageId, PageMeta> = {
    settings: {
      title: 'Settings',
      description: 'Configure store details and preferences for this demo workspace.',
      icon: 'settings',
      demoNote: 'Settings are preview-only and are not saved to a server.',
    },
  };

  protected readonly storeName = signal('Ram Store');
  protected readonly ownerName = signal('Ramesh Singh');
  protected readonly storePhone = signal('+91 98765 43210');
  protected readonly notificationEnabled = signal(true);
  protected readonly savedMessage = signal('');

  protected get meta(): PageMeta {
    return this.metaByPage[this.pageId()];
  }

  protected saveSettings(): void {
    if (!this.storeName().trim() || !this.ownerName().trim() || !this.storePhone().trim()) return;
    this.savedMessage.set(`Settings saved for ${this.storeName().trim()} in this demo session.`);
  }

}

@Component({
  selector: 'app-settings-page',
  standalone: true,
  imports: [DemoPage],
  template: '<app-demo-page [pageId]="\'settings\'" />',
})
export class SettingsPage {}
