import {RotateCcw, Trash2} from 'lucide-react';
import {formatNumber, formatTimeShort} from '../lib/demo.ts';
import type {CoinTransaction} from '../types.ts';
import {Avatar} from './Avatar.tsx';
import {CoinIcon} from './CoinIcon.tsx';

interface HistoryPanelProps {
  balance: number;
  history: CoinTransaction[];
  onResetBalance: () => void;
  onClearHistory: () => void;
  onSelectRecipient: (tx: CoinTransaction) => void;
}

export function HistoryPanel({
  balance,
  history,
  onResetBalance,
  onClearHistory,
  onSelectRecipient,
}: HistoryPanelProps) {
  const totalDistributed = history.reduce((sum, tx) => sum + tx.amount, 0);

  return (
    <aside id="history" className="space-y-6">
      {/* Demo Wallet Summary */}
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[13px] font-medium text-[#6B7280]">الرصيد الافتراضي المتاح</p>
            <div className="mt-2 flex items-center gap-2.5">
              <CoinIcon className="w-7 h-7 shrink-0" />
              <span className="text-3xl font-bold tracking-tight text-[#111318] font-mono tabular-nums">
                {formatNumber(balance)}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onResetBalance}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#374151] border border-[#E5E7EB] rounded-lg hover:bg-[#F9FAFB] hover:text-[#111318] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>تعبئة</span>
          </button>
        </div>

        <div className="mt-5 pt-4 border-t border-[#F0F1F4] grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs text-[#6B7280]">إجمالي الموزّع</p>
            <p className="mt-1 text-base font-semibold text-[#111318] font-mono tabular-nums">
              {formatNumber(totalDistributed)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6B7280]">عدد العمليات</p>
            <p className="mt-1 text-base font-semibold text-[#111318] font-mono tabular-nums">
              {formatNumber(history.length)}
            </p>
          </div>
        </div>
      </section>

      {/* Distribution Log */}
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-6">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#F0F1F4]">
          <h2 className="text-base font-semibold text-[#111318]">سجل التوزيع</h2>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#6B7280] hover:text-[#DC2626] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318] rounded"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>مسح</span>
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-[#374151]">لا توجد عمليات إرسال بعد</p>
            <p className="mt-1.5 text-[13px] text-[#6B7280] leading-relaxed">
              ابحث عن حساب باليوزرنيم واختر عدد العملات لتظهر العملية هنا مباشرة.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#F0F1F4] max-h-[420px] overflow-y-auto -mx-2 px-2">
            {history.map((tx) => (
              <li key={tx.id}>
                <button
                  type="button"
                  onClick={() => onSelectRecipient(tx)}
                  title="انقر لإعادة اختيار هذا الحساب"
                  className="w-full py-3.5 flex items-center justify-between gap-3 text-right hover:bg-[#F9FAFB] -mx-2 px-2 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={tx.avatarUrl}
                      displayName={tx.displayName}
                      username={tx.username}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#111318] truncate">
                        {tx.displayName}
                      </p>
                      <p className="text-xs text-[#6B7280] truncate">
                        <span className="font-mono" dir="ltr">@{tx.username}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{formatTimeShort(tx.createdAt)}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-sm font-semibold text-[#111318] font-mono tabular-nums">
                      {formatNumber(tx.amount)}
                    </span>
                    <CoinIcon className="w-4 h-4 shrink-0" />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}
