import React, { useState } from 'react';
import { Lock, User as UserIcon, ShieldCheck, Shield, Store } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types';
import { SohanLogo } from '../components/Common/SohanLogo';

export function LoginPage() {
  const { login } = useAuth();
  const [portal, setPortal] = useState<UserRole>('ADMIN');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Please enter both username and password');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await login(username.trim(), password, portal);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden border-t-4 border-t-[#172B4D]">
        {/* Official Sohan Hardware Brand Header */}
        <div className="bg-white px-7 pt-6 pb-4 border-b border-[#E2E8F0]">
          <SohanLogo variant="hero" darkBg={false} />
        </div>

        <div className="p-7 sm:p-8">
          <div className="mb-5">
            <h2 className="text-xl font-bold text-[#1E293B]">Sign in to Sohan Hardware</h2>
            <p className="text-sm text-[#64748B] mt-1">Select your counter or administration access.</p>
          </div>

          <div className="mb-5">
            <div className="text-[11px] font-medium text-[#64748B] mb-1.5">Login Access</div>
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => {
                  setPortal('ADMIN');
                  setError('');
                }}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                  portal === 'ADMIN'
                    ? 'bg-[#172B4D] text-white shadow-xs'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                Admin Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setPortal('SELLER');
                  setError('');
                }}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                  portal === 'SELLER'
                    ? 'bg-[#0F766E] text-white shadow-xs'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                <Store className="w-3.5 h-3.5" />
                Seller Login
              </button>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1.5">Username</label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 border border-[#E2E8F0] rounded-lg text-sm text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  placeholder={portal === 'ADMIN' ? 'Enter admin username' : 'Enter seller username'}
                  autoComplete="username"
                  autoFocus
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1.5">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 border border-[#E2E8F0] rounded-lg text-sm text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  placeholder="Enter password"
                  autoComplete="current-password"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className={`w-full py-2.5 px-4 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60 ${
                portal === 'ADMIN'
                  ? 'bg-[#172B4D] hover:bg-[#334E68]'
                  : 'bg-[#0F766E] hover:bg-[#115E59]'
              }`}
            >
              {loading ? 'Signing in...' : portal === 'ADMIN' ? 'Sign In as Admin' : 'Sign In as Seller'}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-[#E2E8F0] flex items-center justify-center gap-2 text-[11px] text-[#64748B]">
            <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span>Sohan Hardware Desktop POS &amp; Inventory Suite</span>
          </div>
        </div>
      </div>
    </div>
  );
}
