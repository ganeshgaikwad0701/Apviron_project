import { useEffect, useRef, useState } from 'react';
import {
  Search,
  Bell,
  Menu,
  LogOut,
  MapPin,
  AlertTriangle,
  ChevronDown,
  User as UserIcon,
  AtSign,
  Mail,
  Shield,
  Store,
  ShieldCheck,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { canAccessPage, ROLE_BADGE_STYLES, ROLE_LABELS } from '../../utils/permissions';
import { formatDateTime } from '../../utils/format';

interface TopBarProps {
  onOpenMobileNav: () => void;
}

export function TopBar({ onOpenMobileNav }: TopBarProps) {
  const { user, logout } = useAuth();
  const {
    globalSearch,
    setGlobalSearch,
    setActivePage,
    notifications,
    locations,
    activeLocationId,
    setActiveLocationId,
  } = useApp();
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const activeLocations = locations.filter((l) => Boolean(l.active));
  const activeLocation = activeLocations.find((l) => l.id === activeLocationId) || null;
  const userEmail = (user as (typeof user & { email?: string | null }) | null)?.email;

  const userInitials = (user?.fullName || user?.username || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');

  return (
    <header className="no-print h-16 bg-white border-b border-[#E2E8F0] px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
      <div className="flex items-center gap-3 flex-1 max-w-xl">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="lg:hidden p-2 rounded-lg text-[#64748B] hover:bg-[#F8FAFC]"
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && globalSearch.trim()) {
                setActivePage('products');
              }
            }}
            placeholder="Search PVC pipes, fasteners, SKU, barcode, or invoices..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#1E293B] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#0F766E]"
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        {activeLocations.length > 0 && (
          <div className="hidden md:flex items-center gap-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-2.5 py-1.5">
            <MapPin className="w-4 h-4 text-[#334E68]" />
            <select
              value={activeLocationId ?? ''}
              onChange={(e) => setActiveLocationId(e.target.value ? Number(e.target.value) : null)}
              className="bg-transparent text-xs font-medium text-[#1E293B] focus:outline-none"
              aria-label="Active stock location"
            >
              {activeLocations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.code} — {loc.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen(false);
              setNotifOpen((p) => !p);
            }}
            className="relative p-2 rounded-lg text-[#64748B] hover:text-[#172B4D] hover:bg-[#F8FAFC]"
            aria-label="Notifications"
          >
            <Bell className="w-5 h-5" />
            {notifications.length > 0 && (
              <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#0F766E] text-white text-[10px] font-bold flex items-center justify-center">
                {notifications.length}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 bg-white border border-[#E2E8F0] rounded-xl shadow-lg z-40 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#E2E8F0] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1E293B]">Alerts & Reminders</span>
                <span className="text-[11px] text-[#64748B]">{notifications.length} active</span>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-[#E2E8F0]/60">
                {notifications.length === 0 ? (
                  <div className="p-4 text-xs text-[#64748B] text-center">No active alerts</div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setActivePage(canAccessPage(user, n.target) ? n.target : 'dashboard');
                        setNotifOpen(false);
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-[#F8FAFC] flex items-start gap-2.5"
                    >
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          n.type === 'danger' ? 'text-[#991B1B]' : 'text-[#D97706]'
                        }`}
                      />
                      <div>
                        <div className="text-xs font-medium text-[#1E293B]">{n.title}</div>
                        <div className="text-[11px] text-[#64748B] mt-0.5">{n.detail}</div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {user && (
          <div ref={profileRef} className="relative pl-2 border-l border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => {
                setNotifOpen(false);
                setProfileOpen((p) => !p);
              }}
              aria-expanded={profileOpen}
              aria-haspopup="menu"
              aria-label="Open profile menu"
              className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 transition-colors"
            >
              <div className="hidden sm:block text-right">
                <div className="text-xs font-semibold text-[#1E293B]">{user.fullName}</div>
                <span
                  className={`inline-block text-[10px] font-medium px-1.5 py-0.2 rounded border ${
                    ROLE_BADGE_STYLES[user.role]
                  }`}
                >
                  {ROLE_LABELS[user.role]}
                </span>
              </div>
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 ${
                  user.role === 'ADMIN' ? 'bg-[#172B4D]' : 'bg-[#0F766E]'
                }`}
              >
                {userInitials}
              </div>
              <ChevronDown
                className={`w-4 h-4 text-[#64748B] transition-transform duration-150 ${
                  profileOpen ? 'rotate-180 text-[#172B4D]' : ''
                }`}
              />
            </button>

            <div
              role="menu"
              aria-hidden={!profileOpen}
              className={`absolute right-0 mt-2 w-72 bg-white border border-[#E2E8F0] rounded-xl shadow-lg z-40 overflow-hidden origin-top-right transition-all duration-150 ${
                profileOpen
                  ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto'
                  : 'opacity-0 scale-95 -translate-y-1 pointer-events-none'
              }`}
            >
              {/* Profile Header */}
              <div className="bg-[#F8FAFC] px-4 py-3.5 border-b border-[#E2E8F0] flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0 ${
                    user.role === 'ADMIN' ? 'bg-[#172B4D]' : 'bg-[#0F766E]'
                  }`}
                >
                  {userInitials}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#1E293B] truncate">{user.fullName}</div>
                  <span
                    className={`inline-block mt-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded border ${
                      ROLE_BADGE_STYLES[user.role]
                    }`}
                  >
                    {ROLE_LABELS[user.role]}
                  </span>
                </div>
              </div>

              {/* Vertical User Information List */}
              <div className="px-4 py-3 space-y-2.5 text-xs">
                <div className="flex items-start gap-2.5">
                  <UserIcon className="w-3.5 h-3.5 text-[#334E68] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-[#64748B]">Name</div>
                    <div className="text-[#1E293B] font-medium truncate">{user.fullName}</div>
                  </div>
                </div>

                {userEmail && (
                  <div className="flex items-start gap-2.5">
                    <Mail className="w-3.5 h-3.5 text-[#334E68] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[10px] font-medium uppercase tracking-wider text-[#64748B]">Email</div>
                      <div className="text-[#1E293B] truncate">{userEmail}</div>
                    </div>
                  </div>
                )}

                {user.username && (
                  <div className="flex items-start gap-2.5">
                    <AtSign className="w-3.5 h-3.5 text-[#334E68] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[10px] font-medium uppercase tracking-wider text-[#64748B]">Username</div>
                      <div className="text-[#1E293B] font-mono truncate">@{user.username}</div>
                    </div>
                  </div>
                )}

                <div className="flex items-start gap-2.5">
                  {user.role === 'ADMIN' ? (
                    <Shield className="w-3.5 h-3.5 text-[#172B4D] shrink-0 mt-0.5" />
                  ) : (
                    <Store className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-[#64748B]">Role</div>
                    <div className="text-[#1E293B] font-medium">{ROLE_LABELS[user.role]}</div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-[#64748B]">Access Scope</div>
                    <div className="text-[#1E293B]">
                      {user.role === 'ADMIN'
                        ? 'Full System Administration'
                        : `${user.permissions.length} Counter Permission(s)`}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-[#64748B]">Status</div>
                    <div className="text-[#15803D] font-medium">{user.active ? 'Active' : 'Inactive'}</div>
                  </div>
                </div>

                {user.lastLoginAt && (
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-3.5 h-3.5 text-[#334E68] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[10px] font-medium uppercase tracking-wider text-[#64748B]">Last Login</div>
                      <div className="text-[#1E293B]">{formatDateTime(user.lastLoginAt)}</div>
                    </div>
                  </div>
                )}

                {activeLocation && (
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-3.5 h-3.5 text-[#334E68] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
                        Active Location
                      </div>
                      <div className="text-[#1E293B] truncate">
                        {activeLocation.code} — {activeLocation.name}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Divider & Logout Action */}
              <div className="border-t border-[#E2E8F0] p-1.5 bg-white">
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={profileOpen ? 0 : -1}
                  onClick={() => {
                    setProfileOpen(false);
                    void logout();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#1E293B] hover:bg-[#F8FAFC] hover:text-[#172B4D] transition-colors"
                >
                  <LogOut className="w-4 h-4 text-[#334E68]" />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
