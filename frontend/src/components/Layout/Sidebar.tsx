import React from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  FileSpreadsheet,
  ReceiptText,
  Package,
  Layers,
  Warehouse,
  ClipboardList,
  Truck,
  Users,
  BookOpen,
  BarChart3,
  Settings,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import type { PageKey } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { canAccessPage } from '../../utils/permissions';
import { SohanLogo } from '../Common/SohanLogo';

interface SidebarProps {
  activePage: PageKey;
  onNavigate: (page: PageKey) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  shopName: string;
}

interface NavItem {
  key: PageKey;
  label: string;
  icon: React.ElementType;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'pos', label: 'POS Billing', icon: ShoppingCart },
  { key: 'sales_management', label: 'Sales Management', icon: FileSpreadsheet },
  { key: 'sales', label: 'Sales & Returns', icon: ReceiptText },
  { key: 'products', label: 'Products & Units', icon: Package },
  { key: 'masters', label: 'Catalog Masters', icon: Layers },
  { key: 'inventory', label: 'Inventory & Stock', icon: Warehouse },
  { key: 'purchases', label: 'Purchases & Returns', icon: ClipboardList },
  { key: 'suppliers', label: 'Suppliers', icon: Truck },
  { key: 'customers', label: 'Customers & Credit', icon: Users },
  { key: 'reports', label: 'Reports & GST', icon: BarChart3 },
  { key: 'settings', label: 'Settings & Audit', icon: Settings },
];

export function Sidebar({
  activePage,
  onNavigate,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  shopName,
}: SidebarProps) {
  const { user } = useAuth();

  const visibleItems = NAV_ITEMS.filter((item) => canAccessPage(user, item.key)).map((item) =>
    item.key === 'dashboard' && user?.role === 'SELLER' ? { ...item, label: 'Seller Counter' } : item
  );

  const navContent = (
    <div className="flex flex-col h-full bg-[#172B4D] text-[#E2E8F0] select-none border-r border-[#334E68]">
      <div className="h-16 px-3 flex items-center justify-between border-b border-[#334E68] shrink-0 bg-[#172B4D]">
        <div className="overflow-hidden" title={shopName}>
          <SohanLogo variant={collapsed ? 'mark' : 'compact'} darkBg markHeightClass="h-8" />
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1 text-[#CBD5E1] hover:text-white"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 py-3 px-2.5 space-y-1 overflow-y-auto">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.key;
          const showSellerCustomerSubmenu =
            item.key === 'customers' &&
            user?.role === 'SELLER' &&
            canAccessPage(user, 'customer_ledger');
          const ledgerActive = activePage === 'customer_ledger';

          return (
            <div key={item.key}>
              <button
                type="button"
                onClick={() => {
                  onNavigate(item.key);
                  onCloseMobile();
                }}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#0F766E] text-white shadow-xs'
                    : 'text-[#CBD5E1] hover:bg-[#334E68] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>

              {showSellerCustomerSubmenu &&
                (collapsed ? (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('customer_ledger');
                      onCloseMobile();
                    }}
                    title="Customer Ledger"
                    className={`mt-1 w-full flex items-center justify-center px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                      ledgerActive
                        ? 'bg-[#0F766E] text-white shadow-xs'
                        : 'text-[#CBD5E1] hover:bg-[#334E68] hover:text-white'
                    }`}
                  >
                    <BookOpen className="w-4 h-4 shrink-0" />
                  </button>
                ) : (
                  <div className="mt-1 ml-4 pl-2.5 border-l border-[#334E68] space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('customer_ledger');
                        onCloseMobile();
                      }}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                        ledgerActive
                          ? 'bg-[#0F766E] text-white shadow-xs'
                          : 'text-[#CBD5E1] hover:bg-[#334E68] hover:text-white'
                      }`}
                    >
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Customer Ledger</span>
                    </button>
                  </div>
                ))}
            </div>
          );
        })}
      </nav>

      <div className="hidden lg:flex p-2.5 border-t border-[#334E68]">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="w-full flex items-center justify-center gap-2 py-2 rounded-lg text-xs text-[#CBD5E1] hover:text-white hover:bg-[#334E68]"
        >
          {collapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <>
              <ChevronLeft className="w-4 h-4" />
              <span>Collapse Menu</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`no-print hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[68px]' : 'w-60'
        }`}
      >
        <div className="fixed top-0 left-0 bottom-0 z-30" style={{ width: collapsed ? '68px' : '240px' }}>
          {navContent}
        </div>
      </aside>

      {mobileOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-[#172B4D]/60" onClick={onCloseMobile} />
          <div className="relative w-64 max-w-[80vw] h-full z-50">{navContent}</div>
        </div>
      )}
    </>
  );
}
