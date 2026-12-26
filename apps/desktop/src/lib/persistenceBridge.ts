import { invoke } from '@tauri-apps/api/core';
import { create } from 'zustand';

export const isTauriRuntime = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const LOCAL_DATA_KEY = 'aqilli-jadval-data';
const LOCAL_SESSION_KEY = 'aqilli-jadval-session';
const LOCAL_UPDATE_RESUME_KEY = 'aqilli-jadval-update-resume';
const UPDATE_RESUME_MAX_AGE_MS = 2 * 60 * 60 * 1000; // 2 soat
const AUTO_BACKUP_INTERVAL_MS = 10 * 60 * 1000; // 10 daqiqa
const SAVE_DEBOUNCE_MS = 450;
const SESSION_DEBOUNCE_MS = 500;

export interface LoadedStateResult {
  payload: string | null;
  savedAt: string | null;
  recoveredFrom: string | null;
  corruptedPrimary: boolean;
}

export interface DiskBackupMeta {
  id: string;
  name: string;
  size: string;
  byteLen: number;
  kind: 'manual' | 'auto' | 'safety' | string;
  createdAt: string;
}

export interface SessionState {
  lastRoute: string;
  savedAt: string;
  cleanExit: boolean;
}

export interface UpdateResumeMarker {
  route: string;
  scrollTop: number;
  targetVersion: string;
  savedAt: string;
}

interface RecoveryStoreState {
  bannerMessage: string | null;
  bannerKind: 'recovery' | 'update';
  resumeRoute: string | null;
  resumeScrollTop: number | null;
  resumeConsumed: boolean;
  scrollConsumed: boolean;
  setBanner: (msg: string | null, kind?: 'recovery' | 'update') => void;
  setResumeRoute: (route: string | null) => void;
  setResumeScroll: (scrollTop: number | null) => void;
  consumeResumeRoute: () => string | null;
  consumeResumeScroll: () => number | null;
}

export const useRecoveryStore = create<RecoveryStoreState>((set, get) => ({
  bannerMessage: null,
  bannerKind: 'recovery',
  resumeRoute: null,
  resumeScrollTop: null,
  resumeConsumed: false,
  scrollConsumed: false,
  setBanner: (msg, kind = 'recovery') => set({ bannerMessage: msg, bannerKind: kind }),
  setResumeRoute: (route) => set({ resumeRoute: route, resumeConsumed: false }),
  setResumeScroll: (scrollTop) => set({ resumeScrollTop: scrollTop, scrollConsumed: false }),
  consumeResumeRoute: () => {
    const cur = get();
    if (cur.resumeConsumed || !cur.resumeRoute) return null;
    set({ resumeConsumed: true });
    return cur.resumeRoute;
  },
  consumeResumeScroll: () => {
    const cur = get();
    if (cur.scrollConsumed || cur.resumeScrollTop === null) return null;
    set({ scrollConsumed: true });
    return cur.resumeScrollTop;
  },
}));

/** Removes accidental Google/Gemini API keys before writing any error to disk. */
export function redactSecrets(raw: string): string {
  return raw.replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_API_KEY]').slice(0, 3500);
}

export async function reportClientError(source: string, error: unknown): Promise<void> {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : (() => {
            try {
              return JSON.stringify(error);
            } catch {
              return String(error);
            }
          })();
  const stack = error instanceof Error ? error.stack : undefined;
  if (!isTauriRuntime()) {
    console.error(`[${source}]`, message, stack);
    return;
  }
  try {
    await invoke('log_client_error', {
      source: redactSecrets(source),
      message: redactSecrets(message),
      stack: stack ? redactSecrets(stack) : null,
    });
  } catch {
    // Logging must never crash the app.
  }
}

export function isValidAppRoute(route: string | null | undefined): route is string {
  if (!route || typeof route !== 'string') return false;
  if (!route.startsWith('/') || route.startsWith('//')) return false;
  if (route.length > 300) return false;
  return /^\/[a-zA-Z0-9\-_/?=&.%]*$/.test(route);
}

export function countStateRichness(data: Record<string, any> | null | undefined): number {
  if (!data || typeof data !== 'object') return 0;
  const keys = ['teachers', 'groups', 'subjects', 'rooms', 'lessons', 'timetable', 'constraints'];
  let total = 0;
  for (const k of keys) {
    if (Array.isArray(data[k])) total += data[k].length;
  }
  return total;
}

/** Extracts only durable domain/settings fields (never actions or full backup blobs). */
export function extractPersistableData(state: any): Record<string, any> {
  return {
    teachers: state.teachers || [],
    groups: state.groups || [],
    subjects: state.subjects || [],
    rooms: state.rooms || [],
    lessons: state.lessons || [],
    specialLessons: state.specialLessons || [],
    constraints: state.constraints || [],
    autoRules: state.autoRules || [],
    timetableId: state.timetableId ?? null,
    timetable: state.timetable || [],
    savedTimetables: Array.isArray(state.savedTimetables) ? state.savedTimetables.slice(-50) : [],
    activeSavedId: state.activeSavedId ?? null,
    activeSavedLocked: Boolean(state.activeSavedLocked),
    importHistory: Array.isArray(state.importHistory) ? state.importHistory.slice(-100) : [],
    conflicts: state.conflicts || [],
    chatMessages: Array.isArray(state.chatMessages) ? state.chatMessages.slice(-200) : [],
    institutionName: state.institutionName || '',
    institutionType: state.institutionType || 'school',
    academicYear: state.academicYear || '2024-2025',
    geminiApiKey: state.geminiApiKey || '',
    exportHeader: state.exportHeader,
    pairSlots: state.pairSlots,
    shiftPairSlots: state.shiftPairSlots,
    groupPairSlots: state.groupPairSlots || {},
    closedDays: state.closedDays || [],
    preferEarlyDays: typeof state.preferEarlyDays === 'boolean' ? state.preferEarlyDays : true,
    blockedTeacherDays: state.blockedTeacherDays || {},
    blockedTeacherPairs: state.blockedTeacherPairs || {},
    blockedTeacherShiftDays: state.blockedTeacherShiftDays || {},
    blockedTeacherShiftPairs: state.blockedTeacherShiftPairs || {},
    blockedSubjectDays: state.blockedSubjectDays || {},
    blockedSubjectPairs: state.blockedSubjectPairs || {},
    blockedSubjectShiftDays: state.blockedSubjectShiftDays || {},
    blockedSubjectShiftPairs: state.blockedSubjectShiftPairs || {},
    blockedGroupDays: state.blockedGroupDays || {},
    blockedGroupPairs: state.blockedGroupPairs || {},
  };
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let sessionTimer: ReturnType<typeof setTimeout> | null = null;
let autoBackupTimer: ReturnType<typeof setInterval> | null = null;
let lastSavedJson = '';
let lastAutoBackupJson = '';
let lastSavedRoute = '';
let lastWorkRoute = '/';
let lastWorkScrollTop = 0;
let pendingSessionRoute: string | null = null;
let bridgeInitialized = false;
let stateGetter: (() => any) | null = null;

function isWorkRoute(route: string): boolean {
  return isValidAppRoute(route) && !route.startsWith('/update');
}

export function getLastWorkRoute(): string {
  return isWorkRoute(lastWorkRoute) ? lastWorkRoute : '/';
}

export function recordWorkScrollTop(scrollTop: number): void {
  if (!Number.isFinite(scrollTop) || scrollTop < 0) return;
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/update')) return;
  lastWorkScrollTop = Math.round(scrollTop);
}

/** Saves current route & scroll position and flushes unsaved edits right before locking the UI. */
export async function preserveViewBeforeLock(): Promise<void> {
  if (typeof window !== 'undefined') {
    const curRoute = window.location.pathname + window.location.search;
    if (isValidAppRoute(curRoute) && curRoute !== '/') {
      useRecoveryStore.getState().setResumeRoute(curRoute);
    }
    const mainEl = document.querySelector('main[data-scroll-container="main"]') as HTMLElement | null;
    const scrollTop = mainEl ? Math.round(mainEl.scrollTop) : lastWorkScrollTop;
    if (scrollTop > 0) {
      lastWorkScrollTop = scrollTop;
      useRecoveryStore.getState().setResumeScroll(scrollTop);
    }
  }
  await flushStateNow(false);
}

function readUpdateResumeMarker(): UpdateResumeMarker | null {
  try {
    const raw = localStorage.getItem(LOCAL_UPDATE_RESUME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UpdateResumeMarker>;
    if (!parsed || typeof parsed.route !== 'string' || !isValidAppRoute(parsed.route)) {
      return null;
    }
    const savedAtMs = parsed.savedAt ? Date.parse(parsed.savedAt) : NaN;
    if (!Number.isFinite(savedAtMs) || Date.now() - savedAtMs > UPDATE_RESUME_MAX_AGE_MS) {
      localStorage.removeItem(LOCAL_UPDATE_RESUME_KEY);
      return null;
    }
    return {
      route: parsed.route,
      scrollTop: typeof parsed.scrollTop === 'number' && parsed.scrollTop >= 0 ? parsed.scrollTop : 0,
      targetVersion: typeof parsed.targetVersion === 'string' ? parsed.targetVersion : '',
      savedAt: parsed.savedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function hasPendingUpdateResume(): boolean {
  return readUpdateResumeMarker() !== null;
}

export function clearUpdateResumeMarker(): void {
  try {
    localStorage.removeItem(LOCAL_UPDATE_RESUME_KEY);
  } catch {
    // ignore
  }
}

/**
 * Safely saves the user's exact active work route, scroll position, app state,
 * and creates a pre-update safety backup before the updater installs & relaunches.
 */
export async function prepareForUpdateRestart(targetVersion: string): Promise<UpdateResumeMarker | null> {
  const curFullRoute =
    typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/';
  const route = isWorkRoute(curFullRoute) ? curFullRoute : getLastWorkRoute();

  let scrollTop = lastWorkScrollTop;
  if (typeof document !== 'undefined' && isWorkRoute(curFullRoute)) {
    const mainEl = document.querySelector('main[data-scroll-container="main"]') as HTMLElement | null;
    if (mainEl) scrollTop = Math.round(mainEl.scrollTop);
  }

  const marker: UpdateResumeMarker = {
    route,
    scrollTop,
    targetVersion,
    savedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(LOCAL_UPDATE_RESUME_KEY, JSON.stringify(marker));
    localStorage.setItem(
      LOCAL_SESSION_KEY,
      JSON.stringify({ lastRoute: route, savedAt: marker.savedAt, cleanExit: false })
    );
  } catch {
    // ignore quota issues
  }

  if (isTauriRuntime()) {
    await invoke('save_session_state', { lastRoute: route, cleanExit: false }).catch(() => {});
  }

  await flushStateNow(false);

  if (stateGetter && isTauriRuntime()) {
    const data = extractPersistableData(stateGetter());
    if (countStateRichness(data) > 0) {
      const { geminiApiKey: _omit, ...safeCopy } = data;
      await createDiskBackupSafe(
        `Yangilanishdan oldingi zaxira${targetVersion ? ` (v${targetVersion})` : ''}`,
        JSON.stringify(safeCopy),
        'safety'
      );
    }
  }

  return marker;
}

export async function flushStateNow(allowEmpty = false): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!stateGetter) return;
  const payloadObj = extractPersistableData(stateGetter());
  const payloadJson = JSON.stringify(payloadObj);
  if (!allowEmpty && payloadJson === lastSavedJson) return;

  if (!isTauriRuntime()) {
    lastSavedJson = payloadJson;
    return;
  }
  try {
    await invoke<string>('save_app_state', { payloadJson, allowEmpty });
    lastSavedJson = payloadJson;
  } catch (err) {
    // Expected when empty state tries to overwrite populated disk state; log silently otherwise.
    console.warn('save_app_state skipped/failed:', err);
  }
}

export async function createDiskBackupSafe(
  name: string,
  dataJson: string,
  kind: 'manual' | 'auto' | 'safety'
): Promise<DiskBackupMeta | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<DiskBackupMeta>('create_disk_backup', { name, dataJson, kind });
  } catch (err) {
    void reportClientError('create_disk_backup', err);
    return null;
  }
}

export async function readDiskBackupSafe(id: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<string>('read_disk_backup', { id });
  } catch (err) {
    void reportClientError('read_disk_backup', err);
    return null;
  }
}

export async function deleteDiskBackupSafe(id: string): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke('delete_disk_backup', { id });
  } catch (err) {
    void reportClientError('delete_disk_backup', err);
  }
}

export async function listDiskBackupsSafe(): Promise<DiskBackupMeta[]> {
  if (!isTauriRuntime()) return [];
  try {
    return await invoke<DiskBackupMeta[]>('list_disk_backups');
  } catch (err) {
    void reportClientError('list_disk_backups', err);
    return [];
  }
}

function writeSessionRouteNow(route: string): void {
  try {
    localStorage.setItem(
      LOCAL_SESSION_KEY,
      JSON.stringify({ lastRoute: route, savedAt: new Date().toISOString(), cleanExit: false })
    );
  } catch {
    // Ignore storage quota issues.
  }
  if (isTauriRuntime()) {
    void invoke('save_session_state', { lastRoute: route, cleanExit: false }).catch(() => {});
  }
  lastSavedRoute = route;
  pendingSessionRoute = null;
}

export function scheduleSessionRouteSave(route: string): void {
  if (!isValidAppRoute(route)) return;
  if (isWorkRoute(route)) {
    lastWorkRoute = route;
  }
  if (route === lastSavedRoute || route === pendingSessionRoute) return;
  pendingSessionRoute = route;
  if (sessionTimer) clearTimeout(sessionTimer);
  // Defer both localStorage & IPC writes so menu clicks have zero synchronous I/O on the click frame.
  sessionTimer = setTimeout(() => {
    sessionTimer = null;
    if (pendingSessionRoute) writeSessionRouteNow(pendingSessionRoute);
  }, SESSION_DEBOUNCE_MS);
}

export function scheduleStateSave(state: any): void {
  if (!bridgeInitialized || !isTauriRuntime()) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const json = JSON.stringify(extractPersistableData(state));
    if (json === lastSavedJson) return;
    void invoke<string>('save_app_state', { payloadJson: json, allowEmpty: false })
      .then(() => {
        lastSavedJson = json;
      })
      .catch((err) => {
        console.warn('Background save_app_state warning:', err);
      });
  }, SAVE_DEBOUNCE_MS);
}

function readLocalRawState(): { state: Record<string, any> | null; legacyBackups: any[] } {
  try {
    const raw = localStorage.getItem(LOCAL_DATA_KEY);
    if (!raw) return { state: null, legacyBackups: [] };
    const parsed = JSON.parse(raw);
    const inner = parsed?.state && typeof parsed.state === 'object' ? parsed.state : parsed;
    const legacyBackups = Array.isArray(inner?.backups) ? inner.backups : [];
    return { state: inner && typeof inner === 'object' ? inner : null, legacyBackups };
  } catch {
    return { state: null, legacyBackups: [] };
  }
}

export async function initPersistenceBridge(opts: {
  getState: () => any;
  hydrateState: (data: Record<string, any>) => void;
  setBackupsFromDisk: (metas: DiskBackupMeta[]) => void;
}): Promise<() => void> {
  stateGetter = opts.getState;
  const recovery = useRecoveryStore.getState();

  const localInfo = readLocalRawState();
  const localRichness = countStateRichness(localInfo.state);

  // Browser-only dev mode fallback: still support update & local session resume
  if (!isTauriRuntime()) {
    const updateMarker = readUpdateResumeMarker();
    if (updateMarker) {
      clearUpdateResumeMarker();
      if (updateMarker.route !== '/') recovery.setResumeRoute(updateMarker.route);
      if (updateMarker.scrollTop > 0) recovery.setResumeScroll(updateMarker.scrollTop);
      recovery.setBanner(
        `Yangilanish o'rnatildi${updateMarker.targetVersion ? ` (v${updateMarker.targetVersion})` : ''}! Ishingiz aynan to'xtagan joyingizdan davom etmoqda.`,
        'update'
      );
      bridgeInitialized = true;
      return () => {};
    }
    try {
      const sRaw = localStorage.getItem(LOCAL_SESSION_KEY);
      if (sRaw) {
        const s = JSON.parse(sRaw) as SessionState;
        if (s && s.cleanExit === false && isValidAppRoute(s.lastRoute) && s.lastRoute !== '/') {
          recovery.setResumeRoute(s.lastRoute);
        }
      }
    } catch {
      // ignore
    }
    bridgeInitialized = true;
    return () => {};
  }

  try {
    // 1. Load disk primary state (with automatic rotating .bak recovery if power cut corrupted state.json)
    const diskResult = await invoke<LoadedStateResult>('load_app_state');
    let diskObj: Record<string, any> | null = null;
    if (diskResult.payload) {
      try {
        const parsed = JSON.parse(diskResult.payload);
        if (parsed && typeof parsed === 'object') diskObj = parsed;
      } catch {
        diskObj = null;
      }
    }
    const diskRichness = countStateRichness(diskObj);

    // 2. Reconcile safely — never let empty data overwrite populated data
    if (diskObj && (diskRichness > 0 || localRichness === 0)) {
      opts.hydrateState(diskObj);
      lastSavedJson = JSON.stringify(extractPersistableData(opts.getState()));
      lastAutoBackupJson = lastSavedJson;
      if (diskResult.recoveredFrom) {
        recovery.setBanner(
          `Kutilmagan o'chish sababli asosiy fayl shikastlangan edi — ma'lumotlar avtomatik ravishda ${diskResult.recoveredFrom} zaxirasidan tiklandi.`
        );
      }
    } else if (localRichness > 0) {
      // First run after upgrade: seed disk atomically from existing localStorage data
      const seedJson = JSON.stringify(extractPersistableData(opts.getState()));
      try {
        await invoke<string>('save_app_state', { payloadJson: seedJson, allowEmpty: false });
        lastSavedJson = seedJson;
        lastAutoBackupJson = seedJson;
      } catch {
        // ignore
      }
    } else {
      lastSavedJson = JSON.stringify(extractPersistableData(opts.getState()));
      lastAutoBackupJson = lastSavedJson;
    }

    // 3. Migrate legacy backups from localStorage to disk files (frees up 5 MB quota & stops lag!)
    if (localInfo.legacyBackups.length > 0) {
      for (const b of localInfo.legacyBackups) {
        if (b && typeof b.data === 'string' && b.data.trim()) {
          await createDiskBackupSafe(
            typeof b.name === 'string' ? b.name : 'Eski zaxira',
            b.data,
            'manual'
          );
        }
      }
      // Rewrite lightweight localStorage copy without huge backup blobs
      try {
        const cleanLocal = extractPersistableData(opts.getState());
        localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify({ state: cleanLocal, version: 0 }));
      } catch {
        // ignore
      }
    }

    // 4. Populate backup metadata list from disk
    const metas = await listDiskBackupsSafe();
    opts.setBackupsFromDisk(metas);

    // 5. Check intentional update-restart marker FIRST (never show scary power-loss banner after updating!)
    const updateMarker = readUpdateResumeMarker();
    if (updateMarker) {
      clearUpdateResumeMarker();
      if (isWorkRoute(updateMarker.route)) {
        lastWorkRoute = updateMarker.route;
      }
      if (updateMarker.route !== '/') {
        recovery.setResumeRoute(updateMarker.route);
      }
      if (updateMarker.scrollTop > 0) {
        recovery.setResumeScroll(updateMarker.scrollTop);
      }
      recovery.setBanner(
        `Yangilanish muvaffaqiyatli o'rnatildi${updateMarker.targetVersion ? ` (v${updateMarker.targetVersion})` : ''}! Ishingiz aynan to'xtagan joyingizdan davom etmoqda.`,
        'update'
      );
    } else {
      // Otherwise check last session state for power-loss / unexpected shutdown recovery
      const prevSession = await invoke<SessionState | null>('load_session_state');
      if (prevSession && !prevSession.cleanExit && isValidAppRoute(prevSession.lastRoute)) {
        if (prevSession.lastRoute !== '/') {
          recovery.setResumeRoute(prevSession.lastRoute);
        }
        if (!useRecoveryStore.getState().bannerMessage) {
          recovery.setBanner(
            "Dastur kutilmaganda yopilgan (elektr o'chishi yoki nosozlik). Oxirgi ish holatingiz va ma'lumotlaringiz tiklandi.",
            'recovery'
          );
        }
      }
    }

    // Mark session as active (cleanExit = false) while running
    const activeRoute = updateMarker?.route && isValidAppRoute(updateMarker.route)
      ? updateMarker.route
      : window.location.pathname + window.location.search;
    await invoke('save_session_state', {
      lastRoute: activeRoute,
      cleanExit: false,
    }).catch(() => {});
  } catch (err) {
    void reportClientError('initPersistenceBridge', err);
  }

  bridgeInitialized = true;

  // 6. Periodic smart auto-backup every 10 minutes (only when data actually changed and is non-empty)
  autoBackupTimer = setInterval(() => {
    if (!stateGetter) return;
    const cur = extractPersistableData(stateGetter());
    if (countStateRichness(cur) === 0) return;
    const json = JSON.stringify(cur);
    if (json === lastAutoBackupJson) return;
    const { geminiApiKey: _omit, ...safeCopy } = cur;
    void createDiskBackupSafe(
      `Avto-zaxira — ${new Date().toLocaleString('uz-UZ')}`,
      JSON.stringify(safeCopy),
      'auto'
    ).then(async (meta) => {
      if (meta) {
        lastAutoBackupJson = json;
        const fresh = await listDiskBackupsSafe();
        opts.setBackupsFromDisk(fresh);
      }
    });
  }, AUTO_BACKUP_INTERVAL_MS);

  const handleFlush = () => {
    if (pendingSessionRoute) {
      if (sessionTimer) {
        clearTimeout(sessionTimer);
        sessionTimer = null;
      }
      writeSessionRouteNow(pendingSessionRoute);
    }
    void flushStateNow(false);
  };
  const handleVisibility = () => {
    if (document.visibilityState === 'hidden') handleFlush();
  };

  window.addEventListener('beforeunload', handleFlush);
  window.addEventListener('pagehide', handleFlush);
  document.addEventListener('visibilitychange', handleVisibility);

  return () => {
    if (autoBackupTimer) {
      clearInterval(autoBackupTimer);
      autoBackupTimer = null;
    }
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (sessionTimer) {
      clearTimeout(sessionTimer);
      sessionTimer = null;
    }
    window.removeEventListener('beforeunload', handleFlush);
    window.removeEventListener('pagehide', handleFlush);
    document.removeEventListener('visibilitychange', handleVisibility);
  };
}
