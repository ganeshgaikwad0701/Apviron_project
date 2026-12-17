interface StatusBadgeProps {
  status: string;
}

const STYLE_MAP: Record<string, string> = {
  COMPLETED: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  POSTED: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  APPROVED: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  ACTIVE: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  DRAFT: 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]',
  PENDING: 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]',
  PARTIALLY_RETURNED: 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]',
  PARTIAL: 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]',
  CANCELLED: 'bg-[#F1F5F9] text-[#334E68] border-[#CBD5E1]',
  REJECTED: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
  RETURNED: 'bg-[#F1F5F9] text-[#334E68] border-[#CBD5E1]',
  INACTIVE: 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]',
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const key = String(status || '').toUpperCase();
  const cls = STYLE_MAP[key] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${cls}`}>
      {key.replace(/_/g, ' ')}
    </span>
  );
}
