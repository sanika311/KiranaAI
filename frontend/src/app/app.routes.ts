import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
  {
    path: 'dashboard',
    loadComponent: () => import('./dashboard/dashboard').then((m) => m.Dashboard),
  },
  {
    path: 'products',
    loadComponent: () => import('./products/products').then((m) => m.Products),
  },
  { path: 'inventory', loadComponent: () => import('./inventory/inventory').then((m) => m.InventoryPage) },
  { path: 'sales', loadComponent: () => import('./sales/sales').then((m) => m.SalesPage) },
  { path: 'purchases', loadComponent: () => import('./purchases/purchases').then((m) => m.PurchasesPage) },
  { path: 'suppliers', loadComponent: () => import('./suppliers/suppliers').then((m) => m.SuppliersPage) },
  { path: 'customers', loadComponent: () => import('./customers/customers').then((m) => m.CustomersPage) },
  { path: 'reports', loadComponent: () => import('./reports/reports').then((m) => m.ReportsPage) },
  { path: 'ai-assistant', loadComponent: () => import('./assistant/assistant').then((m) => m.AssistantPage) },
  { path: 'settings', loadComponent: () => import('./modules/demo-pages').then((m) => m.SettingsPage) },
  { path: '**', redirectTo: 'dashboard' },
];
