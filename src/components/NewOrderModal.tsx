import { useState } from 'react';
import { X } from 'lucide-react';
import { SERVICES, ServiceCode } from '../shared/config.ts';
import { createOrder } from '../client/api.ts';

interface NewOrderModalProps {
  open: boolean;
  today: string;
  actorName: string;
  onActorNameChange: (value: string) => void;
  onClose: () => void;
  onCreated: (reference: string) => void;
}

export function NewOrderModal({
  open,
  today,
  actorName,
  onActorNameChange,
  onClose,
  onCreated,
}: NewOrderModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [email, setEmail] = useState('');
  const [service, setService] = useState<ServiceCode>(ServiceCode.POLICE_CERT);
  const [receivedOn, setReceivedOn] = useState(today);
  const [neededBy, setNeededBy] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await createOrder({
        customerName,
        email,
        service,
        receivedOn: receivedOn || today,
        neededBy: neededBy.trim() ? neededBy : null,
        actor: actorName,
      });
      setCustomerName('');
      setEmail('');
      setNeededBy('');
      setReceivedOn(today);
      onCreated(res.order.reference);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create order.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-[#101828]/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Create new order"
        className="relative z-10 w-full max-w-md rounded-lg border border-[#E4E7EC] bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#101828]">New Order</h2>
            <p className="mt-0.5 text-sm text-[#475467]">
              Adds an order in the Received stage and calculates its target due date.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[#667085] hover:bg-[#F2F4F7] hover:text-[#101828] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-[#FECDCA] bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318]">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="new-name" className="block text-xs font-medium text-[#344054]">
              Customer name
            </label>
            <input
              id="new-name"
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Rohan Patel"
              className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm text-[#101828] focus:border-[#0F4C5C] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="new-email" className="block text-xs font-medium text-[#344054]">
              Customer email
            </label>
            <input
              id="new-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="rohan.patel@example.com"
              className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm text-[#101828] focus:border-[#0F4C5C] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="new-service" className="block text-xs font-medium text-[#344054]">
              Service
            </label>
            <select
              id="new-service"
              value={service}
              onChange={(e) => setService(e.target.value as ServiceCode)}
              className="mt-1 w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#101828] focus:border-[#0F4C5C] focus:outline-none"
            >
              {Object.values(SERVICES).map((svc) => (
                <option key={svc.code} value={svc.code}>
                  {svc.label} ({svc.targetWorkingDays} working days)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-received" className="block text-xs font-medium text-[#344054]">
                Received date
              </label>
              <input
                id="new-received"
                type="date"
                value={receivedOn}
                onChange={(e) => setReceivedOn(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm text-[#101828] focus:border-[#0F4C5C] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="new-needed" className="block text-xs font-medium text-[#344054]">
                Needed by (optional)
              </label>
              <input
                id="new-needed"
                type="date"
                value={neededBy}
                onChange={(e) => setNeededBy(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm text-[#101828] focus:border-[#0F4C5C] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="new-actor" className="block text-xs font-medium text-[#344054]">
              Your name (recorded in history)
            </label>
            <input
              id="new-actor"
              type="text"
              required
              value={actorName}
              onChange={(e) => onActorNameChange(e.target.value)}
              placeholder="e.g. Meera Sharma"
              className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm text-[#101828] focus:border-[#0F4C5C] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-medium text-[#344054] hover:bg-[#F9FAFB] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#0F4C5C] px-4 py-2 text-sm font-medium text-white hover:bg-[#0B3945] disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Creating…' : 'Create order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
