import type { Task } from './drift';

const CACHE_KEY = 'drift:tasks:cache:v1';

// Mirror of the server's task list, kept around so re-opens render instantly.
// Replaced wholesale after every successful Server Action.
export function saveCache(tasks: Task[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(tasks));
  } catch {
    // Quota / private-browsing failure — read cache is a nice-to-have.
  }
}

export function loadCache(): Task[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Task[];
  } catch {
    return null;
  }
}
