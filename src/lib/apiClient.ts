import { auth } from './firebase';

type TokenGetter = () => string | null;
let sessionTokenGetter: TokenGetter | null = null;

export function registerSessionTokenGetter(getter: TokenGetter): void {
  sessionTokenGetter = getter;
}

export async function getActiveAuthToken(): Promise<string | null> {
  const sessionTok = sessionTokenGetter ? sessionTokenGetter() : null;
  if (sessionTok) return sessionTok;
  if (auth.currentUser) {
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      return null;
    }
  }
  return null;
}

export async function apiPost<TReq, TRes>(url: string, body: TReq): Promise<TRes> {
  const token = await getActiveAuthToken();
  if (!token) {
    throw new Error('Please sign in to continue.');
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof data?.error === 'string'
        ? data.error
        : `Request failed with status ${response.status}`;
    throw new Error(message);
  }
  return data as TRes;
}
