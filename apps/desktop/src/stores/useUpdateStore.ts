import { create } from 'zustand';
import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import {
  clearUpdateResumeMarker,
  flushStateNow,
  prepareForUpdateRestart,
} from '../lib/persistenceBridge';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'latest'
  | 'available'
  | 'downloading'
  | 'error'
  | 'done';

export interface UpdateErrorInfo {
  message: string;
  detail: string;
  showReleaseLink: boolean;
}

function formatError(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

export function classifyUpdateError(err: unknown): UpdateErrorInfo {
  const raw = formatError(err);
  const lower = raw.toLowerCase();

  if (lower.includes('404') || lower.includes('not found') || lower.includes('latest.json')) {
    return {
      message:
        "Serverda yangilanish manifest fayli (latest.json) topilmadi (HTTP 404). Yangi relizni qo'lda yuklab olishingiz mumkin.",
      detail: raw,
      showReleaseLink: true,
    };
  }
  if (lower.includes('signature') || lower.includes('pubkey') || lower.includes('minisign') || lower.includes('verify')) {
    return {
      message: "Yangilanish imzosi tasdiqlanmadi. Yangi versiyani qo'lda o'rnating.",
      detail: raw,
      showReleaseLink: true,
    };
  }
  if (lower.includes('permission') || lower.includes('not allowed')) {
    return {
      message: "Yangilanish yoki qayta ishga tushirish uchun ruxsat yetishmadi.",
      detail: raw,
      showReleaseLink: true,
    };
  }
  if (
    lower.includes('network') ||
    lower.includes('timeout') ||
    lower.includes('dns') ||
    lower.includes('failed to fetch') ||
    lower.includes('error sending request') ||
    lower.includes('connection')
  ) {
    return {
      message: "Internet aloqasi yoki serverga ulanishda muammo yuz berdi. Aloqani tekshirib qayta urinib ko'ring.",
      detail: raw,
      showReleaseLink: true,
    };
  }

  return {
    message: "Yangilanishni tekshirishda kutilmagan xatolik yuz berdi.",
    detail: raw,
    showReleaseLink: true,
  };
}

interface UpdateState {
  status: UpdateStatus;
  updateInfo: any | null;
  downloadProgress: number | null;
  downloadedBytes: number;
  errorInfo: UpdateErrorInfo | null;
  manualRestartNeeded: boolean;
  isBusy: boolean;
  dismissedVersion: string | null;
  checkForUpdates: (silent?: boolean) => Promise<void>;
  downloadAndInstall: () => Promise<void>;
  dismissToast: () => void;
}

export const useUpdateStore = create<UpdateState>((set, get) => ({
  status: 'idle',
  updateInfo: null,
  downloadProgress: null,
  downloadedBytes: 0,
  errorInfo: null,
  manualRestartNeeded: false,
  isBusy: false,
  dismissedVersion: null,

  dismissToast: () => {
    const ver = get().updateInfo?.version || '__dismissed__';
    set({ dismissedVersion: ver });
  },

  checkForUpdates: async (silent = false) => {
    const cur = get();
    if (cur.isBusy || cur.status === 'downloading' || cur.status === 'done') return;

    if (silent) {
      // Skip silent check outside Tauri runtime (e.g. plain browser dev preview).
      if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
    } else {
      set({
        status: 'checking',
        errorInfo: null,
        manualRestartNeeded: false,
        isBusy: true,
      });
    }

    if (silent) {
      set({ isBusy: true });
    }

    try {
      const update = await check();
      if (update) {
        set({ updateInfo: update, status: 'available', errorInfo: null });
      } else {
        set({ updateInfo: null, status: 'latest', errorInfo: null });
      }
    } catch (e) {
      if (silent) {
        // Keep previous state intact (e.g. don't clear an already found update when offline).
        console.debug('Silent update check skipped/failed:', e);
      } else {
        console.error('Update check failed:', e);
        set({ errorInfo: classifyUpdateError(e), status: 'error' });
      }
    } finally {
      set({ isBusy: false });
    }
  },

  downloadAndInstall: async () => {
    const { updateInfo, isBusy } = get();
    if (!updateInfo || isBusy) return;

    const targetVersion = String(updateInfo.version || '');

    set({
      isBusy: true,
      errorInfo: null,
      downloadProgress: null,
      downloadedBytes: 0,
      status: 'downloading',
      dismissedVersion: null,
    });

    let installed = false;
    try {
      // Save exact active page, scroll position, app state & pre-update safety backup BEFORE
      // NSIS/MSI updater closes or restarts the app, so work resumes right where the user left off.
      await prepareForUpdateRestart(targetVersion);

      let downloaded = 0;
      let contentLength = 0;

      await updateInfo.downloadAndInstall((event: any) => {
        switch (event.event) {
          case 'Started':
            contentLength = event.data?.contentLength || 0;
            if (contentLength > 0) set({ downloadProgress: 0 });
            break;
          case 'Progress':
            downloaded += event.data?.chunkLength || 0;
            set({
              downloadedBytes: downloaded,
              ...(contentLength > 0
                ? { downloadProgress: Math.min(100, Math.round((downloaded / contentLength) * 100)) }
                : {}),
            });
            break;
          case 'Finished':
            installed = true;
            set({ downloadProgress: 100, status: 'done', updateInfo: null });
            break;
        }
      });

      installed = true;
      set({ status: 'done', updateInfo: null });

      // Flush any edits made during download right before relaunching.
      await flushStateNow(false);

      try {
        await relaunch();
      } catch (relaunchErr) {
        console.error('Relaunch failed:', relaunchErr);
        set({ manualRestartNeeded: true });
      }
    } catch (e) {
      console.error('Update install failed:', e);
      if (installed) {
        set({ status: 'done', updateInfo: null, manualRestartNeeded: true });
      } else {
        clearUpdateResumeMarker();
        set({ errorInfo: classifyUpdateError(e), status: 'error' });
      }
    } finally {
      set({ isBusy: false });
    }
  },
}));
