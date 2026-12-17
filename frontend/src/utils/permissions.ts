import { PageKey, User, UserRole } from '../types';

export const SELLER_ALLOWED_PAGES: PageKey[] = [
  'dashboard',
  'pos',
  'sales_management',
  'sales',
  'products',
  'customers',
  'customer_ledger',
];

export const ADMIN_ONLY_PAGES: PageKey[] = [
  'masters',
  'inventory',
  'purchases',
  'suppliers',
  'reports',
  'settings',
];

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Administrator',
  SELLER: 'Seller',
};

export const ROLE_BADGE_STYLES: Record<UserRole, string> = {
  ADMIN: 'bg-[#172B4D] text-white border-[#172B4D]',
  SELLER: 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]',
};

const PAGE_PERMISSIONS: Record<PageKey, string[]> = {
  dashboard: [],
  pos: ['SALE_CREATE'],
  sales_management: ['SALE_CREATE'],
  sales: ['SALE_VIEW'],
  products: ['PRODUCT_VIEW', 'PRODUCT_MANAGE'],
  masters: ['PRODUCT_MANAGE', 'SETTINGS_MANAGE'],
  inventory: ['STOCK_VIEW', 'STOCK_ADJUST', 'STOCK_ADJUST_APPROVE'],
  purchases: ['PURCHASE_MANAGE'],
  suppliers: ['SUPPLIER_MANAGE', 'PURCHASE_MANAGE'],
  customers: ['CUSTOMER_MANAGE', 'SALE_CREATE'],
  customer_ledger: ['CUSTOMER_MANAGE', 'SALE_VIEW', 'REPORT_VIEW'],
  reports: ['REPORT_VIEW'],
  settings: ['SETTINGS_MANAGE', 'USER_MANAGE', 'AUDIT_VIEW'],
};

export function isAdminUser(user: User | null): boolean {
  return Boolean(user && user.role === 'ADMIN');
}

export function isSellerUser(user: User | null): boolean {
  return Boolean(user && user.role === 'SELLER');
}

export function hasPermission(user: User | null, permission: string): boolean {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  return Array.isArray(user.permissions) && user.permissions.includes(permission);
}

export const can = hasPermission;

export function canAccessPage(user: User | null, page: PageKey): boolean {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (user.role === 'SELLER') {
    if (!SELLER_ALLOWED_PAGES.includes(page)) {
      return false;
    }
    const reqs = PAGE_PERMISSIONS[page] || [];
    if (reqs.length === 0) return true;
    return reqs.some((p) => user.permissions.includes(p));
  }
  return false;
}
