import type { ServiceCode } from '../shared/config.ts';
import type {
  CustomerOrderView,
  EnrichedOrder,
  HistoryEntry,
} from '../shared/domain.ts';
import type { MorningQueueResult } from '../shared/priority.ts';

export interface OrdersSummary {
  total: number;
  open: number;
  late: number;
  atRisk: number;
  onHold: number;
  delivered: number;
  flagged: number;
}

export interface OrdersResponse {
  today: string;
  summary: OrdersSummary;
  orders: EnrichedOrder[];
}

export interface PriorityResponse extends MorningQueueResult {
  today: string;
}

export interface OrderDetailResponse {
  today: string;
  order: EnrichedOrder;
  history: HistoryEntry[];
}

export interface HistoryResponse {
  today: string;
  entries: HistoryEntry[];
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status}).`);
  }
  return data;
}

export async function fetchOrders(filters: {
  stage?: string;
  risk?: string;
  service?: string;
  q?: string;
}): Promise<OrdersResponse> {
  const params = new URLSearchParams();
  if (filters.stage && filters.stage !== 'ALL') params.set('stage', filters.stage);
  if (filters.risk && filters.risk !== 'ALL') params.set('risk', filters.risk);
  if (filters.service && filters.service !== 'ALL') params.set('service', filters.service);
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  const qs = params.toString();
  const res = await fetch(`/api/orders${qs ? `?${qs}` : ''}`);
  return parseJson<OrdersResponse>(res);
}

export async function fetchPriorityQueue(): Promise<PriorityResponse> {
  const res = await fetch('/api/orders/priority');
  return parseJson<PriorityResponse>(res);
}

export async function fetchOrderDetail(reference: string): Promise<OrderDetailResponse> {
  const res = await fetch(`/api/orders/${encodeURIComponent(reference)}`);
  return parseJson<OrderDetailResponse>(res);
}

export async function fetchHistory(limit = 150): Promise<HistoryResponse> {
  const res = await fetch(`/api/history?limit=${limit}`);
  return parseJson<HistoryResponse>(res);
}

export async function createOrder(payload: {
  customerName: string;
  email: string;
  service: ServiceCode;
  receivedOn: string;
  neededBy: string | null;
  actor: string;
}): Promise<{ order: EnrichedOrder; history: HistoryEntry[] }> {
  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson<{ order: EnrichedOrder; history: HistoryEntry[] }>(res);
}

export async function advanceOrder(
  reference: string,
  payload: { actor: string; note?: string },
): Promise<{ order: EnrichedOrder; history: HistoryEntry[] }> {
  const res = await fetch(`/api/orders/${encodeURIComponent(reference)}/advance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson<{ order: EnrichedOrder; history: HistoryEntry[] }>(res);
}

export async function holdOrder(
  reference: string,
  payload: { actor: string; reason: string },
): Promise<{ order: EnrichedOrder; history: HistoryEntry[] }> {
  const res = await fetch(`/api/orders/${encodeURIComponent(reference)}/hold`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson<{ order: EnrichedOrder; history: HistoryEntry[] }>(res);
}

export async function releaseOrderHold(
  reference: string,
  payload: { actor: string; note?: string },
): Promise<{ order: EnrichedOrder; history: HistoryEntry[] }> {
  const res = await fetch(`/api/orders/${encodeURIComponent(reference)}/release-hold`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson<{ order: EnrichedOrder; history: HistoryEntry[] }>(res);
}

export async function updateHoldReason(
  reference: string,
  payload: { actor: string; reason: string },
): Promise<{ order: EnrichedOrder; history: HistoryEntry[] }> {
  const res = await fetch(`/api/orders/${encodeURIComponent(reference)}/hold-reason`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson<{ order: EnrichedOrder; history: HistoryEntry[] }>(res);
}

export async function lookupCustomerOrder(
  reference: string,
  email: string,
): Promise<{ status: CustomerOrderView }> {
  const params = new URLSearchParams({ reference, email });
  const res = await fetch(`/api/customer/status?${params.toString()}`);
  return parseJson<{ status: CustomerOrderView }>(res);
}
