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

declare global {
  interface Window {
    AliradaC2P?: {
      pay: (options: AliradaC2PPayOptions) => Promise<AliradaC2PReceipt>;
    };
  }
}

export const ALIRADA_CANDIDACY_CONFIG = {
  refCode: 'C2P-2LZU-7726',
  previewToken:
    'eyJyZWZfY29kZSI6IkMyUC0yTFpVLTc3MjYiLCJ3aWRnZXRfbmFtZSI6IkFsc2VsbSBMZWFkZXJzaGlwIENhbmRpZGFjeSBGZWUiLCJkZXNjcmlwdGlvbiI6IkFsc2VsbS5jb20gQ2FuZGlkYWN5IEZlZSBmb3IgbGVhZGVyc2hpcCIsInBvaW50c19hbW91bnQiOjYwLCJwYXltZW50X21vZGVsIjoiT25lLVRpbWUiLCJpc3N1ZXJfdWlkIjoiVUlELTEiLCJ0cmlnZ2VyX3R5cGUiOiJPcmRlciBDcmVhdGlvbiIsImxpbmtlZF9saXN0aW5nX2NvZGUiOiJMU1QtU0VSVi0xNSIsImxpc3RpbmdfdHlwZSI6IlNlcnZpY2UiLCJjYXRlZ29yeSI6IkFsc2VsbSBMZWFkZXJzaGlwIENhbmRpZGFjeSBGZWUiLCJpbWFnZV91cmwiOiJodHRwczovL2kuaW1ndXIuY29tL3dxR01FQ0IucG5nIiwibG9jYXRpb24iOiJPbmxpbmUifQ',
  pointsAmount: 60,
};

function ensureAliradaSdkLoaded(): Promise<void> {
  if (window.AliradaC2P?.pay) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://alirada.com/c2p-sdk.js"]'
    );
    if (existing) {
      if (window.AliradaC2P?.pay) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => {
        if (window.AliradaC2P?.pay) resolve();
        else reject(new Error('Alirada C2P SDK did not initialize.'));
      });
      existing.addEventListener('error', () =>
        reject(new Error('Failed to load Alirada C2P SDK from alirada.com.'))
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://alirada.com/c2p-sdk.js';
    script.async = true;
    script.onload = () => {
      if (window.AliradaC2P?.pay) resolve();
      else reject(new Error('Alirada C2P SDK did not initialize.'));
    };
    script.onerror = () =>
      reject(new Error('Failed to load Alirada C2P SDK from alirada.com.'));
    document.head.appendChild(script);
  });
}

export interface AliradaRuntimeConfig {
  refCode: string;
  pointsAmount: number;
  previewToken: string;
}

export async function payCandidacyViaAlirada(
  note?: string,
  config?: Partial<AliradaRuntimeConfig>
): Promise<{
  receipt: AliradaC2PReceipt;
  externalOrderId: string;
}> {
  await ensureAliradaSdkLoaded();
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
