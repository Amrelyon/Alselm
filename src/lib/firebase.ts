import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

interface FirebaseAppletConfig {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
}

const localConfigModules = import.meta.glob('../../firebase-applet-config.json', {
  eager: true,
  import: 'default',
}) as Record<string, FirebaseAppletConfig>;

const localConfig: FirebaseAppletConfig = Object.values(localConfigModules)[0] || {};

const measurementId =
  (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string) || localConfig.measurementId || '';

const firebaseConfig = {
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID as string) || localConfig.projectId || '',
  appId: (import.meta.env.VITE_FIREBASE_APP_ID as string) || localConfig.appId || '',
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY as string) || localConfig.apiKey || '',
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string) || localConfig.authDomain || '',
  storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string) || localConfig.storageBucket || '',
  messagingSenderId:
    (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string) || localConfig.messagingSenderId || '',
  ...(measurementId ? { measurementId } : {}),
};

const firestoreDatabaseId =
  (import.meta.env.VITE_FIREBASE_DATABASE_ID as string) ||
  localConfig.firestoreDatabaseId ||
  '(default)';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

export function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  let candidate = raw.trim();
  if (!candidate) return null;

  // Automatically normalize web URLs pasted without protocol (e.g. "youtu.be/..." or "www.example.com")
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    if (/^(?:www\.)?[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?:[/:?#].*)?$/.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function parseYouTubeStartSeconds(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const match = trimmed.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i);
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  const secs = Number(match[3] || 0);
  const total = hours * 3600 + mins * 60 + secs;
  return total > 0 ? total : null;
}

export function getEmbedVideoUrl(raw?: string): string | null {
  const safe = safeExternalUrl(raw);
  if (!safe) return null;
  try {
    const u = new URL(safe);
    const host = u.hostname.toLowerCase();
    const pathParts = u.pathname.split('/').filter(Boolean);

    // YouTube: watch?v=, youtu.be/, /shorts/, /live/, /embed/, /v/, /playlist?list=
    const isYouTubeDomain =
      host === 'youtu.be' ||
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtube-nocookie.com' ||
      host.endsWith('.youtube-nocookie.com');

    if (isYouTubeDomain) {
      let videoId: string | null = null;
      if (host === 'youtu.be') {
        videoId = pathParts[0] || null;
      } else if (u.searchParams.get('v')) {
        videoId = u.searchParams.get('v');
      } else if (
        pathParts.length >= 2 &&
        ['shorts', 'live', 'embed', 'v'].includes(pathParts[0])
      ) {
        videoId = pathParts[1];
      }

      if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
        const params = new URLSearchParams({ rel: '0' });
        const startSec = parseYouTubeStartSeconds(u.searchParams.get('start') || u.searchParams.get('t'));
        if (startSec) params.set('start', String(startSec));
        const listId = u.searchParams.get('list');
        if (listId && /^[a-zA-Z0-9_-]+$/.test(listId)) params.set('list', listId);
        return `https://www.youtube.com/embed/${videoId}?${params.toString()}`;
      }

      const playlistId = u.searchParams.get('list');
      if (pathParts[0] === 'playlist' && playlistId && /^[a-zA-Z0-9_-]+$/.test(playlistId)) {
        return `https://www.youtube.com/embed/videoseries?list=${playlistId}&rel=0`;
      }
    }

    // Vimeo: vimeo.com/<id>, vimeo.com/<id>/<hash>, vimeo.com/channels/.../<id>, player.vimeo.com/video/<id>
    if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) {
      if (host === 'player.vimeo.com' && pathParts[0] === 'video' && /^\d+$/.test(pathParts[1] || '')) {
        const h = u.searchParams.get('h');
        return `https://player.vimeo.com/video/${pathParts[1]}${h ? `?h=${encodeURIComponent(h)}` : ''}`;
      }
      const numericIndex = pathParts.findIndex((seg) => /^\d{5,15}$/.test(seg));
      if (numericIndex !== -1) {
        const id = pathParts[numericIndex];
        const maybeHash = pathParts[numericIndex + 1];
        const h = u.searchParams.get('h') || (/^[a-f0-9]{6,20}$/i.test(maybeHash || '') ? maybeHash : '');
        return `https://player.vimeo.com/video/${id}${h ? `?h=${encodeURIComponent(h)}` : ''}`;
      }
    }

    // Loom: loom.com/share/<id> or loom.com/embed/<id>
    if ((host === 'loom.com' || host.endsWith('.loom.com')) && pathParts.length >= 2) {
      if (['share', 'embed'].includes(pathParts[0]) && /^[a-f0-9]{16,40}$/i.test(pathParts[1])) {
        return `https://www.loom.com/embed/${pathParts[1]}`;
      }
    }

    // Google Drive file preview: drive.google.com/file/d/<id>/view
    if (host === 'drive.google.com' && pathParts[0] === 'file' && pathParts[1] === 'd' && pathParts[2]) {
      if (/^[a-zA-Z0-9_-]{10,}$/.test(pathParts[2])) {
        return `https://drive.google.com/file/d/${pathParts[2]}/preview`;
      }
    }

    return null;
  } catch {
    return null;
  }
}

export function isDirectVideoFileUrl(raw?: string): boolean {
  const safe = safeExternalUrl(raw);
  if (!safe) return false;
  try {
    const u = new URL(safe);
    return /\.(mp4|webm|ogg|ogv|mov|m4v)(?:$|\?)/i.test(u.pathname + u.search);
  } catch {
    return false;
  }
}
