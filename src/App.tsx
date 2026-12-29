import { useCallback, useEffect, useState } from 'react';
import {
  type OrdersSummary,
  type PriorityResponse,
  fetchHistory,
  fetchOrders,
  fetchPriorityQueue,
} from './client/api.ts';
import { CustomerStatusView } from './components/CustomerStatusView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { NewOrderModal } from './components/NewOrderModal.tsx';
import { OrderDetailDrawer } from './components/OrderDetailDrawer.tsx';
import { OrdersTable } from './components/OrdersTable.tsx';
import { PriorityQueueView } from './components/PriorityQueueView.tsx';
import { DEFAULT_TODAY } from './shared/config.ts';
import type { EnrichedOrder, HistoryEntry } from './shared/domain.ts';

type ViewKey = 'orders' | 'priority' | 'history' | 'customer';

const EMPTY_SUMMARY: OrdersSummary = {
  total: 0,
  open: 0,
  late: 0,
  atRisk: 0,
  onHold: 0,
  delivered: 0,
  flagged: 0,
};

function readInitialView(): ViewKey {
  const hash = window.location.hash.replace('#', '');
  if (hash === 'priority' || hash === 'history' || hash === 'customer' || hash === 'orders') {
    return hash;
  }
  return 'orders';
}

export default function App() {
  const [view, setView] = useState<ViewKey>(readInitialView);
  const [today, setToday] = useState<string>(DEFAULT_TODAY);
  const [actorName, setActorName] = useState<string>(() => {
    try {
      return window.localStorage.getItem('papertrail_actor_name') ?? '';
    } catch {
      return '';
    }
  });

  const [orders, setOrders] = useState<EnrichedOrder[]>([]);
  const [summary, setSummary] = useState<OrdersSummary>(EMPTY_SUMMARY);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  const [stageFilter, setStageFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [serviceFilter, setServiceFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [priorityData, setPriorityData] = useState<PriorityResponse | null>(null);
  const [priorityLoading, setPriorityLoading] = useState(false);
  const [priorityError, setPriorityError] = useState<string | null>(null);

  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const [selectedRef, setSelectedRef] = useState<string | null>(null);
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const handleActorNameChange = useCallback((value: string) => {
    setActorName(value);
    try {
      window.localStorage.setItem('papertrail_actor_name', value);
    } catch {
      // Ignore storage failures in restricted browsing modes.
    }
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const navigate = useCallback((nextView: ViewKey) => {
    setView(nextView);
    window.history.replaceState(null, '', `#${nextView}`);
  }, []);

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const res = await fetchOrders({
        stage: stageFilter,
        risk: riskFilter,
        service: serviceFilter,
        q: searchQuery,
      });
      setToday(res.today);
      setSummary(res.summary);
      setOrders(res.orders);
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Failed to load orders.');
    } finally {
      setOrdersLoading(false);
    }
  }, [stageFilter, riskFilter, serviceFilter, searchQuery]);

  const loadPriority = useCallback(async () => {
    setPriorityLoading(true);
    setPriorityError(null);
    try {
      const res = await fetchPriorityQueue();
      setToday(res.today);
      setPriorityData(res);
    } catch (err) {
      setPriorityError(err instanceof Error ? err.message : 'Failed to load morning queue.');
    } finally {
      setPriorityLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await fetchHistory();
      setToday(res.today);
      setHistoryEntries(res.entries);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Failed to load history.');
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    if (view === 'priority') loadPriority();
    if (view === 'history') loadHistory();
  }, [view, loadPriority, loadHistory]);

  const refreshActiveData = useCallback(
    (message: string) => {
      showToast(message);
      loadOrders();
      if (view === 'priority' || priorityData) loadPriority();
      if (view === 'history' || historyEntries.length > 0) loadHistory();
    },
    [showToast, loadOrders, view, priorityData, loadPriority, historyEntries.length, loadHistory],
  );

  const navItems: Array<{ key: ViewKey; label: string }> = [
    { key: 'orders', label: 'Orders' },
    { key: 'priority', label: 'Top 10' },
    { key: 'history', label: 'History' },
    { key: 'customer', label: 'Customer Status' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FB] text-[#101828]">
      {/* Clean 3-zone top bar */}
      <header className="sticky top-0 z-30 border-b border-[#E4E7EC] bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#orders"
            onClick={(e) => {
              e.preventDefault();
              navigate('orders');
            }}
            className="font-display text-lg font-bold tracking-tight text-[#101828] whitespace-nowrap shrink-0"
          >
            PaperTrail
          </a>

          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-5 overflow-x-auto sm:gap-7"
          >
            {navItems.map((item) => {
              const active = view === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigate(item.key)}
                  className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-[#0F4C5C] underline decoration-2 underline-offset-8'
                      : 'text-[#475467] hover:text-[#101828]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setNewOrderOpen(true)}
            className="rounded-lg bg-[#0F4C5C] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B3945] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            New Order
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {view === 'orders' && (
          <OrdersTable
            today={today}
            summary={summary}
            orders={orders}
            loading={ordersLoading}
            error={ordersError}
            stageFilter={stageFilter}
            riskFilter={riskFilter}
            serviceFilter={serviceFilter}
            searchQuery={searchQuery}
            onStageFilterChange={setStageFilter}
            onRiskFilterChange={setRiskFilter}
            onServiceFilterChange={setServiceFilter}
            onSearchQueryChange={setSearchQuery}
            onResetFilters={() => {
              setStageFilter('ALL');
              setRiskFilter('ALL');
              setServiceFilter('ALL');
              setSearchQuery('');
            }}
            onSelectOrder={setSelectedRef}
          />
        )}

        {view === 'priority' && (
          <PriorityQueueView
            data={priorityData}
            loading={priorityLoading}
            error={priorityError}
            onSelectOrder={setSelectedRef}
          />
        )}

        {view === 'history' && (
          <HistoryView
            entries={historyEntries}
            loading={historyLoading}
            error={historyError}
            onSelectOrder={setSelectedRef}
          />
        )}

        {view === 'customer' && <CustomerStatusView />}
      </main>

      <OrderDetailDrawer
        reference={selectedRef}
        actorName={actorName}
        onActorNameChange={handleActorNameChange}
        onClose={() => setSelectedRef(null)}
        onOrderUpdated={refreshActiveData}
      />

      <NewOrderModal
        open={newOrderOpen}
        today={today}
        actorName={actorName}
        onActorNameChange={handleActorNameChange}
        onClose={() => setNewOrderOpen(false)}
        onCreated={(ref) => {
          setNewOrderOpen(false);
          refreshActiveData(`Order ${ref} created.`);
          setSelectedRef(ref);
        }}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 rounded-lg border border-[#E4E7EC] bg-[#101828] px-4 py-2.5 text-sm font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
