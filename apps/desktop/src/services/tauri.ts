import { invoke } from '@tauri-apps/api/core';

export async function tauriInvoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    console.error(`Tauri command failed: ${command}`, error);
    throw error;
  }
}

// Health
export const healthCheck = () => tauriInvoke<string>('health_check');
export const getAppVersion = () => tauriInvoke<string>('get_app_version');
