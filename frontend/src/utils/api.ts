const TOKEN_KEY = 'hsm_auth_token';

export interface SavedBillPdfResult {
  ok: boolean;
  canceled?: boolean;
  filePath?: string;
  fileName?: string;
  directory?: string;
}

declare global {
  interface Window {
    electronAPI?: {
      isElectron: boolean;
      apiBaseUrl: string;
      saveBillPdf?: (payload: { html: string; invoiceNo: string; format: string }) => Promise<SavedBillPdfResult>;
      downloadBillPdf?: (payload: { html: string; invoiceNo: string; format: string }) => Promise<SavedBillPdfResult>;
      openBillPdf?: (filePath: string) => Promise<{ ok: boolean; error?: string | null }>;
      showBillFolder?: (filePath?: string) => Promise<{ ok: boolean }>;
    };
  }
}

function resolveUrl(url: string): string {
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  if (typeof window !== 'undefined') {
    if (window.electronAPI?.apiBaseUrl) {
      return `${window.electronAPI.apiBaseUrl}${url}`;
    }
    if (window.location.protocol === 'file:') {
      return `http://127.0.0.1:8080${url}`;
    }
  }
  return url;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiFetch<T = unknown>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(resolveUrl(url), { ...options, headers });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { error: text || 'Unexpected server response' };
  }

  if (!res.ok) {
    throw new ApiError(String(json.error || `Request failed (${res.status})`), res.status, json);
  }
  return json as T;
}
