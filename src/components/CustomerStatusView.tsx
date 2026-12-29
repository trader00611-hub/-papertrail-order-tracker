import { useState } from 'react';
import { Check, Pause, Search } from 'lucide-react';
import { formatReadableDate } from '../shared/dates.ts';
import type { CustomerOrderView } from '../shared/domain.ts';
import { lookupCustomerOrder } from '../client/api.ts';

const SAMPLE_LOOKUPS = [
  { label: 'In progress', ref: 'PT-1001', email: 'asha.menon@example.com' },
  { label: 'On hold', ref: 'PT-1004', email: 'lucas.pereira@example.com' },
  { label: 'Delivered', ref: 'PT-1005', email: 'sara.haddad@example.com' },
  { label: 'Mixed-case email', ref: 'PT-1003', email: 'mei.tanaka@example.com' },
];

export function CustomerStatusView() {
  const [reference, setReference] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CustomerOrderView | null>(null);

  async function runLookup(refValue: string, emailValue: string) {
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const data = await lookupCustomerOrder(refValue, emailValue);
      setResult(data.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check your order status.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    runLookup(reference, email);
  }

  return (
    <div className="mx-auto max-w-2xl py-4 space-y-8">
      <div className="text-center">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#101828] [text-wrap:balance]">
          Track your document order
        </h1>
        <p className="mt-2 text-sm text-[#475467]">
          Enter your order reference and the email address used when you placed your order.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-[#E4E7EC] bg-white p-6 space-y-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="customer-ref"
              className="block text-xs font-medium text-[#344054]"
            >
              Order reference
            </label>
            <input
              id="customer-ref"
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="PT-1001"
              autoComplete="off"
              className="mt-1.5 w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2.5 font-mono text-sm text-[#101828] placeholder:text-[#98A2B3] focus:border-[#0F4C5C] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="customer-email"
              className="block text-xs font-medium text-[#344054]"
            >
              Email address
            </label>
            <input
              id="customer-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              className="mt-1.5 w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2.5 text-sm text-[#101828] placeholder:text-[#98A2B3] focus:border-[#0F4C5C] focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F4C5C] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0B3945] disabled:opacity-50 cursor-pointer"
        >
          <Search className="h-4 w-4" />
          {loading ? 'Checking status…' : 'Check order status'}
        </button>

        <div className="pt-2 border-t border-[#EAECF0] flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#667085]">
          <span>Try an example:</span>
          {SAMPLE_LOOKUPS.map((sample) => (
            <button
              key={sample.ref}
              type="button"
              onClick={() => {
                setReference(sample.ref);
                setEmail(sample.email);
                runLookup(sample.ref, sample.email);
              }}
              className="font-medium text-[#0F4C5C] hover:underline whitespace-nowrap cursor-pointer"
            >
              {sample.ref} ({sample.label})
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#FECDCA] bg-[#FEF3F2] px-5 py-4 text-sm text-[#B42318]"
        >
          {error}
        </div>
      )}

      {result && (
        <div className="rounded-lg border border-[#E4E7EC] bg-white p-6 space-y-6">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <div>
              <div className="font-mono text-xs text-[#667085] tabular-nums">
                {result.reference}
                <span aria-hidden="true" className="mx-2 text-[#D0D5DD]">·</span>
                {result.serviceLabel}
              </div>
              <h2 className="mt-1 font-display text-2xl font-semibold text-[#101828]">
                {result.stageLabel}
              </h2>
            </div>
            <div className="text-xs text-[#667085]">
              Last updated {formatReadableDate(result.lastUpdatedDate)}
            </div>
          </div>

          <p className="text-sm leading-relaxed text-[#344054]">{result.summary}</p>

          {result.actionRequired && result.holdMessage && (
            <div className="rounded-lg border border-[#FEDF89] bg-[#FFFAEB] px-4 py-3 text-sm text-[#93370D]">
              {result.holdMessage}
            </div>
          )}

          {/* Friendly 5-step progress tracker */}
          <ol className="space-y-3 border-t border-[#EAECF0] pt-5">
            {result.steps.map((step, idx) => (
              <li key={step.stage} className="flex items-center gap-3.5 text-sm">
                <div
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium ${
                    step.state === 'completed'
                      ? 'border-[#0F4C5C] bg-[#0F4C5C] text-white'
                      : step.state === 'paused'
                        ? 'border-[#B54708] bg-[#FFFAEB] text-[#B54708]'
                        : step.state === 'current'
                          ? 'border-[#0F4C5C] bg-white text-[#0F4C5C]'
                          : 'border-[#D0D5DD] bg-white text-[#98A2B3]'
                  }`}
                >
                  {step.state === 'completed' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : step.state === 'paused' ? (
                    <Pause className="h-3 w-3" />
                  ) : (
                    <span className="tabular-nums">{idx + 1}</span>
                  )}
                </div>
                <span
                  className={
                    step.state === 'upcoming'
                      ? 'text-[#667085]'
                      : step.state === 'paused'
                        ? 'font-medium text-[#93370D]'
                        : 'font-medium text-[#101828]'
                  }
                >
                  {step.label}
                  {step.state === 'paused' ? ' — paused' : ''}
                  {step.state === 'current' ? ' — current step' : ''}
                </span>
              </li>
            ))}
          </ol>

          <div className="grid gap-4 border-t border-[#EAECF0] pt-5 text-sm sm:grid-cols-2">
            <div>
              <div className="text-xs text-[#667085]">Order received</div>
              <div className="mt-0.5 font-medium text-[#101828]">
                {formatReadableDate(result.receivedOn)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#667085]">
                {result.isDelivered ? 'Delivered on' : 'Estimated completion'}
              </div>
              <div className="mt-0.5 font-medium text-[#101828]">
                {formatReadableDate(
                  result.isDelivered && result.deliveredOn
                    ? result.deliveredOn
                    : result.estimatedDate,
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
