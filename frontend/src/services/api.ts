const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:3333"
)
  .trim()
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");

const AUTH_STORAGE_KEY = "mc-escalas-auth";

export type StoreInfo = {
  id: string;
  name: string;
  slug: string;
};

export type AuthSession = {
  token: string;
  expiresIn: number;
  user: {
    id: string;
    username: string;
  };
  store: StoreInfo;
};

function normalizePath(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;

  return normalized.startsWith("/api/")
    ? normalized
    : `/api${normalized}`;
}

// ==========================================
// SESSÃO
// ==========================================

export function getAuthSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);

    if (!raw) return null;

    const session = JSON.parse(raw) as AuthSession;

    if (!session.token || !session.store?.id) {
      return null;
    }

    return session;
  } catch {
    return null;
  }
}

export function saveAuthSession(session: AuthSession): void {
  localStorage.setItem(
    AUTH_STORAGE_KEY,
    JSON.stringify(session)
  );
}

export function clearAuthSession(): void {
  localStorage.removeItem(AUTH_STORAGE_KEY);
}

// ==========================================
// LOGIN
// ==========================================

export async function login(
  username: string,
  password: string
): Promise<AuthSession> {
  const response = await fetch(
    `${API_URL}/api/auth/login`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        username,
        password,
      }),
    }
  );

  const body = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      body?.message || "Não foi possível entrar."
    );
  }

  return body as AuthSession;
}

// ==========================================
// REQUISIÇÕES AUTENTICADAS
// ==========================================

export async function apiRequest<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const session = getAuthSession();
  const normalizedPath = normalizePath(path);

  const response = await fetch(
    `${API_URL}${normalizedPath}`,
    {
      ...init,
      headers: {
        "Content-Type": "application/json",

        ...(session?.token
          ? {
              Authorization: `Bearer ${session.token}`,
            }
          : {}),

        ...(init?.headers || {}),
      },
    }
  );

  if (
    response.status === 401 &&
    normalizedPath !== "/api/auth/login"
  ) {
    clearAuthSession();

    window.dispatchEvent(
      new CustomEvent("mc-auth-expired")
    );
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);

    throw new Error(
      body?.message || `Erro HTTP ${response.status}`
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}
