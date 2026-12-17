import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppNotification, PageKey, ShopSettings, StockLocation, TaxRate } from '../types';
import { apiFetch } from '../utils/api';
import { useAuth } from './AuthContext';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
  action?: ToastAction;
}

interface AppContextValue {
  shop: ShopSettings;
  locations: StockLocation[];
  taxRates: TaxRate[];
  activeLocationId: number | null;
  setActiveLocationId: (locationId: number | null) => void;
  activePage: PageKey;
  setActivePage: (page: PageKey) => void;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  notifications: AppNotification[];
  refreshBootstrap: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  toast: (message: string, type?: ToastType, action?: ToastAction) => void;
}

const DEFAULT_SHOP: ShopSettings = {
  id: 1,
  shop_name: 'Sohan Hardware',
  address: null,
  phone: null,
  gstin: null,
  invoice_prefix: 'INV',
  print_format: 'THERMAL_80',
  logo_path: null,
  bill_footer: null,
};

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [shop, setShop] = useState<ShopSettings>(DEFAULT_SHOP);
  const [locations, setLocations] = useState<StockLocation[]>([]);
  const [taxRates, setTaxRates] = useState<TaxRate[]>([]);
  const [activeLocationId, setActiveLocationState] = useState<number | null>(() => {
    const saved = localStorage.getItem('hsm_location_id');
    return saved ? Number(saved) : null;
  });
  const [activePage, setActivePage] = useState<PageKey>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(1);

  const toast = useCallback((message: string, type: ToastType = 'info', action?: ToastAction) => {
    const id = toastSeq.current++;
    setToasts((prev) => [...prev.slice(-4), { id, message, type, action }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, action ? 6500 : 3600);
  }, []);

  const setActiveLocationId = useCallback((locationId: number | null) => {
    setActiveLocationState(locationId);
    if (locationId) {
      localStorage.setItem('hsm_location_id', String(locationId));
    } else {
      localStorage.removeItem('hsm_location_id');
    }
  }, []);

  const refreshBootstrap = useCallback(async () => {
    if (!user) return;
    try {
      const data = await apiFetch<{
        shop: ShopSettings;
        locations: StockLocation[];
        taxRates: TaxRate[];
      }>('/api/settings');
      if (data.shop) {
        const normalizedName =
          !data.shop.shop_name || data.shop.shop_name.trim().toLowerCase() === 'my hardware shop'
            ? 'Sohan Hardware'
            : data.shop.shop_name;
        setShop({ ...data.shop, shop_name: normalizedName });
      }
      const locs = data.locations || [];
      setLocations(locs);
      setTaxRates(data.taxRates || []);

      const activeLocs = locs.filter((l) => Boolean(l.active));
      const candidateLocs = activeLocs.length > 0 ? activeLocs : locs;
      if (candidateLocs.length > 0) {
        const storedId = Number(localStorage.getItem('hsm_location_id'));
        const validStored = candidateLocs.some((l) => l.id === storedId);
        if (!validStored) {
          setActiveLocationId(candidateLocs[0].id);
        } else {
          setActiveLocationState(storedId);
        }
      }
    } catch {
      // ignore transient error
    }
  }, [user, setActiveLocationId]);

  const refreshNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const q = activeLocationId ? `?locationId=${activeLocationId}` : '';
      const endpoint = user.role === 'SELLER' ? `/api/dashboard/seller${q}` : `/api/dashboard/admin${q}`;
      const data = await apiFetch<{ notifications?: AppNotification[] }>(endpoint);
      setNotifications(data.notifications || []);
    } catch {
      setNotifications([]);
    }
  }, [user, activeLocationId]);

  useEffect(() => {
    if (user) {
      setActivePage('dashboard');
      void refreshBootstrap();
    } else {
      setNotifications([]);
    }
  }, [user, refreshBootstrap]);

  useEffect(() => {
    if (user) {
      void refreshNotifications();
    }
  }, [user, activeLocationId, refreshNotifications]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!user) return;
      if (e.key === 'F1') {
        e.preventDefault();
        setActivePage('pos');
      } else if (e.key === 'F2') {
        e.preventDefault();
        setActivePage('products');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user]);

  return (
    <AppContext.Provider
      value={{
        shop,
        locations,
        taxRates,
        activeLocationId,
        setActiveLocationId,
        activePage,
        setActivePage,
        globalSearch,
        setGlobalSearch,
        notifications,
        refreshBootstrap,
        refreshNotifications,
        toast,
      }}
    >
      {children}
      {toasts.length > 0 && (
        <div className="no-print fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-md">
          {toasts.map((t) => {
            const cls =
              t.type === 'error'
                ? 'bg-[#991B1B] text-white'
                : t.type === 'success'
                ? 'bg-[#15803D] text-white'
                : 'bg-[#172B4D] text-white';
            return (
              <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium flex items-center justify-between gap-3 ${cls}`}>
                <span>{t.message}</span>
                {t.action && (
                  <button
                    type="button"
                    onClick={() => {
                      t.action?.onClick();
                    }}
                    className="shrink-0 px-2.5 py-1 rounded bg-white/20 hover:bg-white/30 text-xs font-semibold text-white border border-white/30"
                  >
                    {t.action.label}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
