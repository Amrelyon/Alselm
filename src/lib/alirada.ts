export interface AliradaC2PReceipt {
  ref_code: string;
  order_id: string | number;
  order_number?: string;
  points_amount?: number;
  payer_uid?: string;
  issuer_uid?: string;
  external_order_id?: string;
  paid_at?: string;
}

export interface AliradaC2PPayOptions {
  refCode: string;
  previewToken: string;
  quantity: number;
  externalOrderId: string;
  note: string;
  returnUrl: string;
}

export interface AliradaQuickPayPayload {
  transaction_id?: string | number;
  tx_id?: string | number;
  id?: string | number;
  order_id?: string | number;
  order_number?: string;
  receipt_number?: string;
  reference?: string;
  points_amount?: number | string;
  amount?: number | string;
  payer_uid?: string;
  sender_uid?: string;
  target_uid?: string;
  recipient_uid?: string;
  widget_code?: string;
  service?: string;
  service_type?: string;
  status?: string;
  detail?: string;
  [key: string]: unknown;
}

export interface AliradaQuickPayOpenOptions {
  widgetCode: string;
  previewToken: string;
  targetUid?: string;
  triggerType?: string;
  targetLockMode?: 'flexible' | 'locked';
  enabledServices?: string[];
  requiredClientFields?: Array<{ name: string; mandatory: boolean }>;
  autoRedirect?: boolean;
  onSuccess?: (tx: AliradaQuickPayPayload) => void;
  onTrigger?: (trg: AliradaQuickPayPayload) => void;
  onCancel?: () => void;
  onClose?: () => void;
  onError?: (err: unknown) => void;
}

export interface AliradaWidgetTriggerPayload {
  tx_id?: string | number;
  receipt_number?: string;
  service?: string;
  service_type?: string;
  client_uid?: string;
  target_uid?: string;
  points?: number | string;
  points_amount?: number | string;
  amount?: number | string;
  status?: string;
  detail?: string;
  trigger_mode?: string;
  redirect_url?: string;
  client_info?: Record<string, unknown> | string;
  order_number?: string;
  [key: string]: unknown;
}

declare global {
  interface Window {
    AliradaC2P?: {
      pay: (options: AliradaC2PPayOptions) => Promise<AliradaC2PReceipt>;
    };
    AliradaPayWidget?: {
      open: (options: AliradaQuickPayOpenOptions) => unknown;
    };
  }
}

export const ALIRADA_CANDIDACY_CONFIG = {
  refCode: 'C2P-2LZU-7726',
  previewToken:
    'eyJyZWZfY29kZSI6IkMyUC0yTFpVLTc3MjYiLCJ3aWRnZXRfbmFtZSI6IkFsc2VsbSBMZWFkZXJzaGlwIENhbmRpZGFjeSBGZWUiLCJkZXNjcmlwdGlvbiI6IkFsc2VsbS5jb20gQ2FuZGlkYWN5IEZlZSBmb3IgbGVhZGVyc2hpcCIsInBvaW50c19hbW91bnQiOjYwLCJwYXltZW50X21vZGVsIjoiT25lLVRpbWUiLCJpc3N1ZXJfdWlkIjoiVUlELTEiLCJ0cmlnZ2VyX3R5cGUiOiJPcmRlciBDcmVhdGlvbiIsImxpbmtlZF9saXN0aW5nX2NvZGUiOiJMU1QtU0VSVi0xNSIsImxpc3RpbmdfdHlwZSI6IlNlcnZpY2UiLCJjYXRlZ29yeSI6IkFsc2VsbSBMZWFkZXJzaGlwIENhbmRpZGFjeSBGZWUiLCJpbWFnZV91cmwiOiJodHRwczovL2kuaW1ndXIuY29tL3dxR01FQ0IucG5nIiwibG9jYXRpb24iOiJPbmxpbmUifQ',
  pointsAmount: 60,
};

export const ALIRADA_QUICKPAY_CONFIG = {
  widgetCode: 'GPW-MJKG-3542',
  previewToken:
    'eyJ3aWRnZXRfY29kZSI6IkdQVy1NSktHLTM1NDIiLCJvd25lcl91aWQiOiJVSUQtMSIsInRpdGxlIjoiUHVibGljIEFsaXJhZGEgUXVpY2stUGF5IFdpZGdldCIsImRlc2NyaXB0aW9uIjoiUHVibGljIHBsYXRmb3JtIHdpZGdldDogc2lnbiBpbiB3aXRoIEFsaXJhZGEsIGVudGVyIHlvdXIgVUlEIGFuZCB0aGUgVGFyZ2V0IFVJRCB5b3UgYXJlIHBheWluZywgYW5kIGNvbXBsZXRlIGFueSBlbmFibGVkIHNlcnZpY2UuIiwiZW5hYmxlZF9zZXJ2aWNlcyI6WyJwMnBfdHJhbnNmZXIiXSwiYWxsb3dlZF9wbGF0Zm9ybV91cmxzIjpbImh0dHBzOi8vYWxzZWxtLmNvbSJdLCJzZXJ2aWNlX3BsYXRmb3JtX21hcCI6e30sInRhcmdldF9sb2NrX21vZGUiOiJmbGV4aWJsZSIsInRyaWdnZXJfdHlwZSI6Ik5vbmUiLCJyZXF1aXJlZF9jbGllbnRfZmllbGRzIjpbXX0',
};

export const ALIRADA_SERVICES: Array<{ id: string; label: string }> = [
  { id: 'service_log', label: 'Service Log' },
  { id: 'requested_servant', label: 'Requested Servant' },
  { id: 'marketplace_order', label: 'Marketplace Order' },
  { id: 'project_investment', label: 'Project Investment' },
  { id: 'p2p_transfer', label: 'P2P Transfer' },
  { id: 'c2p_checkout', label: 'C2P Checkout' },
  { id: 'batch_payment', label: 'Batch Payment' },
  { id: 'point_exchange', label: 'Point Exchange' },
];

export const ALIRADA_TRIGGER_MODES = [
  'None',
  'Redirect URL',
  'Webhook / Notification',
  'Unlock Content / Access Grant',
  'External Order Creation Sync',
  'Manual Verification',
] as const;

export function decodeQuickPayPreviewToken(token: string): Record<string, unknown> | null {
  try {
    const normalized = token.trim().replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const decoded = JSON.parse(atob(padded));
    return decoded && typeof decoded === 'object' ? (decoded as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function buildLeaderTriggerPreviewToken(
  baseToken: string,
  opts: {
    widgetCode?: string;
    targetUid?: string;
    triggerType?: string;
    targetLockMode?: 'flexible' | 'locked';
    enabledServices?: string[];
    requiredClientFields?: Array<{ name: string; mandatory: boolean }>;
  }
): string {
  const parsed = decodeQuickPayPreviewToken(baseToken || ALIRADA_QUICKPAY_CONFIG.previewToken);
  if (!parsed) return baseToken;
  if (opts.widgetCode?.trim()) parsed.widget_code = opts.widgetCode.trim();
  if (opts.targetUid?.trim()) parsed.target_uid = opts.targetUid.trim();
  if (opts.targetLockMode) parsed.target_lock_mode = opts.targetLockMode;
  if (opts.triggerType) parsed.trigger_type = opts.triggerType;
  if (opts.enabledServices && opts.enabledServices.length > 0) {
    parsed.enabled_services = opts.enabledServices;
  }
  if (opts.requiredClientFields) {
    parsed.required_client_fields = opts.requiredClientFields.map((f) => ({
      name: f.name,
      label: f.name,
      mandatory: Boolean(f.mandatory),
      required: Boolean(f.mandatory),
    }));
  }
  return btoa(JSON.stringify(parsed)).replace(/=+$/, '');
}

function isSdkReady(mode: 'c2p' | 'quickpay'): boolean {
  if (mode === 'quickpay') {
    return Boolean(window.AliradaPayWidget?.open);
  }
  return Boolean(window.AliradaC2P?.pay);
}

function ensureAliradaSdkLoaded(mode: 'c2p' | 'quickpay' = 'c2p'): Promise<void> {
  if (isSdkReady(mode)) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const checkWithGrace = () => {
      if (isSdkReady(mode)) {
        resolve();
        return;
      }
      window.setTimeout(() => {
        if (isSdkReady(mode)) resolve();
        else {
          reject(
            new Error(
              mode === 'quickpay'
                ? 'Alirada Quick-Pay SDK did not initialize.'
                : 'Alirada C2P SDK did not initialize.'
            )
          );
        }
      }, 250);
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://alirada.com/c2p-sdk.js"]'
    );
    if (existing) {
      if (isSdkReady(mode)) {
        resolve();
        return;
      }
      existing.addEventListener('load', checkWithGrace, { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Failed to load Alirada SDK from alirada.com.')),
        { once: true }
      );
      window.setTimeout(() => {
        if (isSdkReady(mode)) resolve();
      }, 600);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://alirada.com/c2p-sdk.js';
    script.async = true;
    script.onload = checkWithGrace;
    script.onerror = () =>
      reject(new Error('Failed to load Alirada SDK from alirada.com.'));
    document.head.appendChild(script);
  });
}

export interface AliradaRuntimeConfig {
  refCode: string;
  pointsAmount: number;
  previewToken: string;
  quickPayWidgetCode?: string;
  quickPayPreviewToken?: string;
  targetUid?: string;
  triggerType?: string;
  targetLockMode?: 'flexible' | 'locked';
  enabledServices?: string[];
  requiredClientFields?: Array<{ name: string; mandatory: boolean }>;
}

export async function payCandidacyViaAlirada(
  note?: string,
  config?: Partial<AliradaRuntimeConfig>
): Promise<{
  receipt: AliradaC2PReceipt;
  externalOrderId: string;
}> {
  await ensureAliradaSdkLoaded('c2p');
  if (!window.AliradaC2P?.pay) {
    throw new Error('Alirada C2P payment widget is unavailable.');
  }

  const refCode = (config?.refCode || ALIRADA_CANDIDACY_CONFIG.refCode).trim();
  const previewToken = (config?.previewToken || ALIRADA_CANDIDACY_CONFIG.previewToken).trim();

  const externalOrderId = `EXT-ORD-${Date.now()}`;
  const receipt = await window.AliradaC2P.pay({
    refCode,
    previewToken,
    quantity: 1,
    externalOrderId,
    note: note || 'Checkout from external service',
    returnUrl: window.location.href,
  });

  return { receipt, externalOrderId };
}

export interface QuickPayCompletionResult {
  transactionId: string;
  orderNumber?: string;
  pointsAmount?: number;
  payerUid?: string;
  targetUid?: string;
  serviceType?: string;
  aliradaStatus?: string;
  aliradaDetail?: string;
  clientInfoSummary?: string;
  redirectUrl?: string;
  triggerMode?: string;
  triggerSource: 'ALIRADA_WIDGET_TRIGGER' | 'ALIRADA_WIDGET_TX_RECORDED' | 'onSuccess' | 'onTrigger' | 'promise';
  widgetCode: string;
  rawPayload: AliradaQuickPayPayload;
}

function summarizeClientInfo(info: unknown): string | undefined {
  if (!info) return undefined;
  if (typeof info === 'string') return info.trim().slice(0, 500) || undefined;
  if (typeof info === 'object') {
    const entries = Object.entries(info as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
      .map(([k, v]) => `${k}: ${String(v).trim()}`);
    return entries.length > 0 ? entries.join(' · ').slice(0, 500) : undefined;
  }
  return undefined;
}

export function extractQuickPayFields(
  payload: AliradaQuickPayPayload | AliradaWidgetTriggerPayload | undefined,
  widgetCode: string,
  fallbackTxId: string,
  triggerSource: QuickPayCompletionResult['triggerSource'],
  fallbackTargetUid?: string
): QuickPayCompletionResult {
  const raw = (payload || {}) as AliradaQuickPayPayload & AliradaWidgetTriggerPayload;
  const nestedPayload =
    raw.payload && typeof raw.payload === 'object'
      ? (raw.payload as AliradaQuickPayPayload & AliradaWidgetTriggerPayload)
      : undefined;
  const nestedTx =
    raw.transaction && typeof raw.transaction === 'object'
      ? (raw.transaction as AliradaQuickPayPayload)
      : undefined;
  const nestedReceipt =
    raw.receipt && typeof raw.receipt === 'object'
      ? (raw.receipt as AliradaQuickPayPayload)
      : undefined;

  const data = {
    ...(nestedPayload || {}),
    ...raw,
  } as AliradaQuickPayPayload & AliradaWidgetTriggerPayload;

  const rawTxId =
    data.tx_id ??
    data.transaction_id ??
    data.order_id ??
    data.reference ??
    data.id ??
    nestedTx?.tx_id ??
    nestedTx?.transaction_id ??
    nestedTx?.id ??
    nestedReceipt?.tx_id ??
    nestedReceipt?.order_id ??
    fallbackTxId;

  const rawOrderNum =
    data.receipt_number ??
    data.receipt_code ??
    data.confirmation_code ??
    data.reference_code ??
    data.order_number ??
    data.reference ??
    nestedTx?.order_number ??
    nestedReceipt?.order_number ??
    nestedReceipt?.receipt_number;

  const rawPts =
    data.points ??
    data.points_amount ??
    data.amount ??
    data.pts ??
    data.total ??
    nestedTx?.points_amount ??
    nestedTx?.amount ??
    nestedReceipt?.points_amount;
  const parsedPts = rawPts !== undefined ? Number(rawPts) : NaN;

  const rawPayer =
    data.client_uid ??
    data.payer_uid ??
    data.sender_uid ??
    nestedTx?.payer_uid ??
    nestedReceipt?.payer_uid;
  const payerUid = typeof rawPayer === 'string' && rawPayer.trim() ? rawPayer.trim() : undefined;

  const rawTarget =
    data.target_uid ??
    data.recipient_uid ??
    nestedTx?.target_uid ??
    nestedReceipt?.target_uid;
  const targetUid =
    typeof rawTarget === 'string' && rawTarget.trim() ? rawTarget.trim() : fallbackTargetUid;

  const rawService = data.service ?? data.service_type ?? nestedTx?.service;
  const serviceType =
    typeof rawService === 'string' && rawService.trim()
      ? rawService.trim().slice(0, 64)
      : undefined;

  const rawStatus = data.status ?? nestedTx?.status ?? nestedReceipt?.status;
  const aliradaStatus =
    typeof rawStatus === 'string' && rawStatus.trim()
      ? rawStatus.trim().slice(0, 64)
      : undefined;

  const rawDetail = data.detail ?? nestedTx?.detail;
  const aliradaDetail =
    typeof rawDetail === 'string' && rawDetail.trim()
      ? rawDetail.trim().slice(0, 200)
      : undefined;

  const triggerMode =
    typeof data.trigger_mode === 'string' && data.trigger_mode.trim()
      ? data.trigger_mode.trim().slice(0, 64)
      : undefined;

  const redirectUrl =
    typeof data.redirect_url === 'string' && data.redirect_url.trim()
      ? data.redirect_url.trim()
      : undefined;

  const clientInfoSummary = summarizeClientInfo(data.client_info);
  const cleanTxId = String(rawTxId || fallbackTxId).trim().slice(0, 128);
  const cleanOrderNum = rawOrderNum ? String(rawOrderNum).trim().slice(0, 128) : undefined;

  return {
    transactionId: cleanTxId,
    orderNumber: cleanOrderNum || cleanTxId,
    pointsAmount: Number.isFinite(parsedPts) && parsedPts > 0 ? parsedPts : undefined,
    payerUid,
    targetUid,
    serviceType,
    aliradaStatus,
    aliradaDetail,
    clientInfoSummary,
    redirectUrl,
    triggerMode,
    triggerSource,
    widgetCode,
    rawPayload: data as AliradaQuickPayPayload,
  };
}

export async function openAliradaQuickPayWidget(
  config?: Partial<AliradaRuntimeConfig>
): Promise<QuickPayCompletionResult> {
  await ensureAliradaSdkLoaded('quickpay');
  if (!window.AliradaPayWidget?.open) {
    throw new Error('Alirada Quick-Pay widget is unavailable.');
  }

  const widgetCode = (
    config?.quickPayWidgetCode || ALIRADA_QUICKPAY_CONFIG.widgetCode
  ).trim();
  const previewToken = (
    config?.quickPayPreviewToken || ALIRADA_QUICKPAY_CONFIG.previewToken
  ).trim();
  const fallbackTxId = `QPW-${Date.now()}`;
  const configuredTargetUid = config?.targetUid?.trim() || undefined;

  return new Promise<QuickPayCompletionResult>((resolve, reject) => {
    let settled = false;
    let mergeTimer: number | null = null;
    let mergedPayload: Record<string, unknown> = {};
    let bestSource: QuickPayCompletionResult['triggerSource'] = 'onSuccess';
    let hasCompletionEvent = false;

    const cleanup = () => {
      window.removeEventListener('message', handleTriggerMessage);
      if (mergeTimer !== null) {
        window.clearTimeout(mergeTimer);
        mergeTimer = null;
      }
    };

    const settleOnce = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(
        extractQuickPayFields(
          mergedPayload as AliradaQuickPayPayload,
          widgetCode,
          fallbackTxId,
          bestSource,
          configuredTargetUid
        )
      );
    };

    const scheduleCompletion = (
      payload: AliradaQuickPayPayload | AliradaWidgetTriggerPayload | undefined,
      source: QuickPayCompletionResult['triggerSource'],
      immediate: boolean
    ) => {
      if (settled) return;
      hasCompletionEvent = true;
      const incomingObj =
        payload && typeof payload === 'object'
          ? (payload as Record<string, unknown>)
          : {};
      mergedPayload = { ...mergedPayload, ...incomingObj };
      if (source === 'ALIRADA_WIDGET_TRIGGER' || !bestSource) {
        bestSource = source;
      }

      if (immediate) {
        settleOnce();
        return;
      }
      if (mergeTimer === null) {
        mergeTimer = window.setTimeout(settleOnce, 350);
      }
    };

    const finishError = (err: Error) => {
      if (settled) return;
      if (hasCompletionEvent) {
        settleOnce();
        return;
      }
      settled = true;
      cleanup();
      reject(err);
    };

    const handleTriggerMessage = (event: MessageEvent) => {
      if (!event.data) return;
      if (event.data.type === 'ALIRADA_WIDGET_TX_RECORDED') {
        const p = (
          event.data.payload && typeof event.data.payload === 'object'
            ? event.data.payload
            : event.data
        ) as AliradaWidgetTriggerPayload;
        scheduleCompletion(p, 'ALIRADA_WIDGET_TX_RECORDED', false);
      } else if (event.data.type === 'ALIRADA_WIDGET_TRIGGER') {
        const p = (
          event.data.payload && typeof event.data.payload === 'object'
            ? event.data.payload
            : event.data
        ) as AliradaWidgetTriggerPayload;
        scheduleCompletion(p, 'ALIRADA_WIDGET_TRIGGER', false);
      }
    };

    window.addEventListener('message', handleTriggerMessage);

    try {
      const openPayload: AliradaQuickPayOpenOptions & { closeOnSuccess?: boolean; closeDelayMs?: number } = {
        widgetCode,
        previewToken,
        autoRedirect: false,
        closeOnSuccess: true,
        closeDelayMs: 650,
        onSuccess: (tx) => {
          scheduleCompletion(tx, 'onSuccess', false);
        },
        onTrigger: (trg) => {
          scheduleCompletion(trg, 'onTrigger', false);
        },
        onCancel: () => {
          finishError(new Error('Alirada Quick-Pay transfer was cancelled.'));
        },
        onClose: () => {
          window.setTimeout(() => {
            if (hasCompletionEvent) {
              settleOnce();
            } else if (!settled) {
              finishError(new Error('Alirada Quick-Pay widget closed before completion.'));
            }
          }, 450);
        },
        onError: (err) => {
          finishError(err instanceof Error ? err : new Error('Alirada Quick-Pay failed.'));
        },
      };

      if (configuredTargetUid) {
        openPayload.targetUid = configuredTargetUid;
      }
      if (config?.triggerType && config.triggerType !== 'None') {
        openPayload.triggerType = config.triggerType;
      }
      if (config?.targetLockMode) {
        openPayload.targetLockMode = config.targetLockMode;
      }
      if (config?.enabledServices && config.enabledServices.length > 0) {
        openPayload.enabledServices = config.enabledServices;
      }
      if (config?.requiredClientFields && config.requiredClientFields.length > 0) {
        openPayload.requiredClientFields = config.requiredClientFields;
      }

      const maybePromise = window.AliradaPayWidget!.open(openPayload);

      if (maybePromise && typeof (maybePromise as Promise<unknown>).then === 'function') {
        (maybePromise as Promise<AliradaQuickPayPayload | undefined>).then(
          (res) => {
            if (res && !settled) {
              scheduleCompletion(res, 'promise', false);
            }
          },
          (err) => {
            finishError(err instanceof Error ? err : new Error('Alirada Quick-Pay failed.'));
          }
        );
      }
    } catch (err) {
      finishError(
        err instanceof Error ? err : new Error('Unable to open Alirada Quick-Pay widget.')
      );
    }
  });
}
