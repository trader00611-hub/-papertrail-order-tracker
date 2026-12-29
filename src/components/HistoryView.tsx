import { STAGE_LABELS } from '../shared/config.ts';
import type { HistoryEntry } from '../shared/domain.ts';

interface HistoryViewProps {
  entries: HistoryEntry[];
  loading: boolean;
  error: string | null;
  onSelectOrder: (reference: string) => void;
}

const ACTION_LABELS: Record<HistoryEntry['action'], string> = {
  IMPORTED: 'Imported',
  CREATED: 'Created',
  ADVANCED: 'Moved stage',
  HELD: 'Put on hold',
  RELEASED_HOLD: 'Released hold',
  HOLD_REASON_UPDATED: 'Updated hold reason',
};

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function HistoryView({
  entries,
  loading,
  error,
  onSelectOrder,
}: HistoryViewProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#101828]">
          Order History
        </h1>
        <p className="mt-1 text-sm text-[#475467]">
          Every change recorded across PaperTrail: what changed, when it happened, and who made it.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-[#FECDCA] bg-[#FEF3F2] px-4 py-3 text-sm text-[#B42318]">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-[#E4E7EC] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E4E7EC] bg-[#F9FAFB] text-xs font-medium text-[#667085]">
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Transition</th>
                <th className="px-4 py-3">Details</th>
                <th className="px-4 py-3">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAECF0]">
              {loading &&
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="px-4 py-3.5" colSpan={6}>
                      <div className="h-4 w-full max-w-lg rounded bg-[#EAECF0]" />
                    </td>
                  </tr>
                ))}

              {!loading && entries.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-sm text-[#667085]">
                    No history records yet.
                  </td>
                </tr>
              )}

              {!loading &&
                entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#F9FAFB]">
                    <td className="px-4 py-3.5 font-mono text-xs text-[#667085] whitespace-nowrap tabular-nums">
                      {formatTimestamp(entry.changedAt)}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectOrder(entry.orderReference)}
                        className="font-mono text-xs font-medium text-[#0F4C5C] hover:underline tabular-nums cursor-pointer"
                      >
                        {entry.orderReference}
                      </button>
                    </td>
                    <td className="px-4 py-3.5 font-medium text-[#101828] whitespace-nowrap">
                      {ACTION_LABELS[entry.action]}
                    </td>
                    <td className="px-4 py-3.5 text-[#475467] whitespace-nowrap">
                      {entry.fromStage ? `${STAGE_LABELS[entry.fromStage]} → ` : ''}
                      <span className="text-[#101828]">{STAGE_LABELS[entry.toStage]}</span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#475467] max-w-xs">
                      {entry.reason && <div className="text-[#101828]">{entry.reason}</div>}
                      {entry.note && <div>{entry.note}</div>}
                      {!entry.reason && !entry.note && <span className="text-[#98A2B3]">—</span>}
                    </td>
                    <td className="px-4 py-3.5 text-sm text-[#344054] whitespace-nowrap">
                      {entry.actor}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
