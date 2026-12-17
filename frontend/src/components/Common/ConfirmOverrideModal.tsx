import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { Modal } from './Modal';

interface ConfirmOverrideModalProps {
  open: boolean;
  title: string;
  description: string;
  onClose: () => void;
  onConfirm: (overrideAuth: { username: string; password: string }) => Promise<void> | void;
}

export function ConfirmOverrideModal({
  open,
  title,
  description,
  onClose,
  onConfirm,
}: ConfirmOverrideModalProps) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setError('Administrator username and password are required');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onConfirm({ username: username.trim(), password: password.trim() });
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authorization failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start gap-3 p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[#1E293B] text-sm">
          <ShieldAlert className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
          <p>{description}</p>
        </div>

        {error && (
          <div className="p-2.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs font-medium">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[#1E293B] mb-1">Authorizing Administrator Username</label>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg text-sm text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            placeholder="e.g. admin"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#1E293B] mb-1">Administrator Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg text-sm text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            placeholder="Enter administrator password"
            autoFocus
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-slate-100 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 text-sm font-medium text-white bg-[#172B4D] hover:bg-[#334E68] rounded-lg disabled:opacity-50"
          >
            {submitting ? 'Verifying...' : 'Authorize & Proceed'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
