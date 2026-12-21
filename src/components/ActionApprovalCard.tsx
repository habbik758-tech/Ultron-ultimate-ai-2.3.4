import { Check, ShieldAlert, X } from 'lucide-react';
import type { PendingAction } from '../types';
import { getAccentInk } from './M3UI';

interface ActionApprovalCardProps {
  action: PendingAction;
  accentColor?: string;
  onApprove: (action: PendingAction) => void;
  onReject: (actionId: string) => void;
}

export function ActionApprovalCard({
  action,
  accentColor = '#ff2a1f',
  onApprove,
  onReject,
}: ActionApprovalCardProps) {
  const status = action.status ?? 'pending';
  const inkColor = getAccentInk(accentColor);

  return (
    <div className="rounded-3xl border border-white/[0.08] bg-[#191920] p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <div
          className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
          style={{ backgroundColor: `${accentColor}1F`, color: accentColor }}
        >
          <ShieldAlert className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium" style={{ color: accentColor }}>
            Approval required
          </p>
          <p className="mt-0.5 text-sm font-semibold text-white">{action.title}</p>
          <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA] break-words">
            {action.summary}
          </p>

          {status === 'pending' ? (
            <div className="mt-3.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onApprove(action)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl px-4 text-sm font-semibold transition-transform active:scale-[0.98] cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: accentColor, color: inkColor }}
              >
                <Check className="h-4 w-4" />
                <span>Approve</span>
              </button>
              <button
                type="button"
                onClick={() => onReject(action.id)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-[#141419] px-4 text-sm font-medium text-[#E4E4E7] hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap"
              >
                <X className="h-4 w-4" />
                <span>Dismiss</span>
              </button>
            </div>
          ) : (
            <p
              className={`mt-2.5 text-xs font-medium ${
                status === 'approved' ? 'text-emerald-400' : 'text-[#A1A1AA]'
              }`}
            >
              {status === 'approved' ? 'Approved and applied' : 'Dismissed'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
