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
  reference?: string;
  points_amount?: number | string;
  amount?: number | string;
  payer_uid?: string;
  sender_uid?: string;
  target_uid?: string;
  recipient_uid?: string;
  widget_code?: string;
  status?: string;
  [key: string]: unknown;
}

export interface AliradaQuickPayOpenOptions {
  widgetCode: string;
  previewToken: string;
  targetUid?: string;
  triggerType?: string;
  targetLockMode?: 'flexible' | 'locked';
  autoRedirect?: boolean;
  onSuccess?: (tx: AliradaQuickPayPayload) => void;
  onTrigger?: (trg: AliradaQuickPayPayload) => void;
  onCancel?: () => void;
  onClose?: () => void;
  onError?: (err: unknown) => void;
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
  }
): string {
  const parsed = decodeQuickPayPreviewToken(baseToken || ALIRADA_QUICKPAY_CONFIG.previewToken);
  if (!parsed) return baseToken;
  if (opts.widgetCode?.trim()) parsed.widget_code = opts.widgetCode.trim();
  if (opts.targetUid?.trim()) parsed.target_uid = opts.targetUid.trim();
  if (opts.targetLockMode) parsed.target_lock_mode = opts.targetLockMode;
  if (opts.triggerType) {
    parsed.trigger_type =
      opts.triggerType === 'target_uid_p2p'
        ? 'Target UID Payment'
        : opts.triggerType === 'on_trigger'
        ? 'Post-Payment Trigger'
        : 'Payment Success';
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
  triggerSource: 'onSuccess' | 'onTrigger' | 'promise';
  widgetCode: string;
  rawPayload: AliradaQuickPayPayload;
}

function extractQuickPayFields(
  payload: AliradaQuickPayPayload | undefined,
  widgetCode: string,
  fallbackTxId: string,
  triggerSource: 'onSuccess' | 'onTrigger' | 'promise',
  fallbackTargetUid?: string
): QuickPayCompletionResult {
  const data = payload || {};
  const nestedTx =
    data.transaction && typeof data.transaction === 'object'
      ? (data.transaction as AliradaQuickPayPayload)
      : undefined;

  const rawTxId =
    data.transaction_id ??
    data.tx_id ??
    data.order_id ??
    data.reference ??
    data.id ??
    nestedTx?.transaction_id ??
    nestedTx?.id ??
    fallbackTxId;

  const rawOrderNum = data.order_number ?? nestedTx?.order_number;
  const rawPts =
    data.points_amount ??
    data.amount ??
    data.pts ??
    data.total ??
    nestedTx?.points_amount ??
    nestedTx?.amount;
  const parsedPts = rawPts !== undefined ? Number(rawPts) : NaN;

  const payerUid =
    typeof (data.payer_uid ?? data.sender_uid ?? nestedTx?.payer_uid) === 'string'
      ? String(data.payer_uid ?? data.sender_uid ?? nestedTx?.payer_uid).trim()
      : undefined;
  const targetUid =
    typeof (data.target_uid ?? data.recipient_uid ?? nestedTx?.target_uid) === 'string'
      ? String(data.target_uid ?? data.recipient_uid ?? nestedTx?.target_uid).trim()
      : fallbackTargetUid;

  return {
    transactionId: String(rawTxId || fallbackTxId).slice(0, 128),
    orderNumber: rawOrderNum ? String(rawOrderNum).slice(0, 128) : undefined,
    pointsAmount: Number.isFinite(parsedPts) && parsedPts > 0 ? parsedPts : undefined,
    payerUid,
    targetUid,
    triggerSource,
    widgetCode,
    rawPayload: data,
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
    let triggerFallbackTimer: number | null = null;

    const finishSuccess = (
      payload: AliradaQuickPayPayload | undefined,
      source: 'onSuccess' | 'onTrigger' | 'promise'
    ) => {
      if (settled) return;
      settled = true;
      if (triggerFallbackTimer !== null) window.clearTimeout(triggerFallbackTimer);
      resolve(
        extractQuickPayFields(payload, widgetCode, fallbackTxId, source, configuredTargetUid)
      );
    };

    try {
      const openPayload: AliradaQuickPayOpenOptions = {
        widgetCode,
        previewToken,
        autoRedirect: false,
        onSuccess: (tx) => {
          finishSuccess(tx, 'onSuccess');
        },
        onTrigger: (trg) => {
          // Wait briefly in case onSuccess fires immediately alongside onTrigger
          if (triggerFallbackTimer === null && !settled) {
            triggerFallbackTimer = window.setTimeout(() => {
              finishSuccess(trg, 'onTrigger');
            }, 350);
          }
        },
        onCancel: () => {
          if (settled) return;
          settled = true;
          if (triggerFallbackTimer !== null) window.clearTimeout(triggerFallbackTimer);
          reject(new Error('Alirada Quick-Pay transfer was cancelled.'));
        },
        onClose: () => {
          window.setTimeout(() => {
            if (!settled) {
              settled = true;
              if (triggerFallbackTimer !== null) window.clearTimeout(triggerFallbackTimer);
              reject(new Error('Alirada Quick-Pay widget closed before completion.'));
            }
          }, 400);
        },
        onError: (err) => {
          if (settled) return;
          settled = true;
          if (triggerFallbackTimer !== null) window.clearTimeout(triggerFallbackTimer);
          reject(err instanceof Error ? err : new Error('Alirada Quick-Pay failed.'));
        },
      };

      if (configuredTargetUid) {
        openPayload.targetUid = configuredTargetUid;
      }
      if (config?.triggerType) {
        openPayload.triggerType = config.triggerType;
      }
      if (config?.targetLockMode) {
        openPayload.targetLockMode = config.targetLockMode;
      }

      const maybePromise = window.AliradaPayWidget!.open(openPayload);

      if (maybePromise && typeof (maybePromise as Promise<unknown>).then === 'function') {
        (maybePromise as Promise<AliradaQuickPayPayload | undefined>).then(
          (res) => {
            if (res && !settled) finishSuccess(res, 'promise');
          },
          (err) => {
            if (!settled) {
              settled = true;
              reject(err instanceof Error ? err : new Error('Alirada Quick-Pay failed.'));
            }
          }
        );
      }
    } catch (err) {
      if (!settled) {
        settled = true;
        reject(err instanceof Error ? err : new Error('Unable to open Alirada Quick-Pay widget.'));
      }
    }
  });
}
