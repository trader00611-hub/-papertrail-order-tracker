/**
 * Single place to configure PaperTrail's reference "today" date and core domain rules.
 * Override at runtime with the PAPERTRAIL_TODAY environment variable (YYYY-MM-DD).
 */
export const DEFAULT_TODAY = '2027-01-11';

export const AT_RISK_WINDOW_WORKING_DAYS = 2;
export const STALE_HOLD_WORKING_DAYS = 5;
export const TOP_QUEUE_LIMIT = 10;

export enum ServiceCode {
  POLICE_CERT = 'POLICE_CERT',
  APOSTILLE = 'APOSTILLE',
  FINGERPRINT = 'FINGERPRINT',
}

export enum OrderStage {
  RECEIVED = 'RECEIVED',
  DOCS_CHECKED = 'DOCS_CHECKED',
  SUBMITTED = 'SUBMITTED',
  ISSUED = 'ISSUED',
  DELIVERED = 'DELIVERED',
  ON_HOLD = 'ON_HOLD',
}

export const PIPELINE_STAGES: readonly OrderStage[] = [
  OrderStage.RECEIVED,
  OrderStage.DOCS_CHECKED,
  OrderStage.SUBMITTED,
  OrderStage.ISSUED,
  OrderStage.DELIVERED,
] as const;

export const HOLDABLE_STAGES: readonly OrderStage[] = [
  OrderStage.RECEIVED,
  OrderStage.DOCS_CHECKED,
  OrderStage.SUBMITTED,
  OrderStage.ISSUED,
] as const;

export interface ServiceConfig {
  code: ServiceCode;
  label: string;
  targetWorkingDays: number;
}

export const SERVICES: Record<ServiceCode, ServiceConfig> = {
  [ServiceCode.POLICE_CERT]: {
    code: ServiceCode.POLICE_CERT,
    label: 'Police certificate',
    targetWorkingDays: 10,
  },
  [ServiceCode.APOSTILLE]: {
    code: ServiceCode.APOSTILLE,
    label: 'Apostille',
    targetWorkingDays: 7,
  },
  [ServiceCode.FINGERPRINT]: {
    code: ServiceCode.FINGERPRINT,
    label: 'Fingerprinting',
    targetWorkingDays: 3,
  },
};

export const STAGE_LABELS: Record<OrderStage, string> = {
  [OrderStage.RECEIVED]: 'Received',
  [OrderStage.DOCS_CHECKED]: 'Documents checked',
  [OrderStage.SUBMITTED]: 'Submitted',
  [OrderStage.ISSUED]: 'Issued',
  [OrderStage.DELIVERED]: 'Delivered',
  [OrderStage.ON_HOLD]: 'On hold',
};

export const CUSTOMER_STAGE_SUMMARIES: Record<OrderStage, string> = {
  [OrderStage.RECEIVED]:
    'We have received your order and it is queued for our team to review your documents.',
  [OrderStage.DOCS_CHECKED]:
    'Our team has checked your documents and is preparing your application for submission.',
  [OrderStage.SUBMITTED]:
    'Your application has been submitted to the issuing authority and is being processed.',
  [OrderStage.ISSUED]:
    'Your document has been issued and is being prepared for delivery to you.',
  [OrderStage.DELIVERED]:
    'Your document has been delivered. Please contact us if you need any further help.',
  [OrderStage.ON_HOLD]:
    'We have temporarily paused your order while a detail is resolved.',
};
