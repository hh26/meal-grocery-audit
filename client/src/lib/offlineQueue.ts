import type {
  AddChecklistItemInput,
  PatchPantryInput,
  UpdateChecklistItemInput,
  UpdateHouseholdTaskInput,
} from '../types/api';

export type OfflineMutationInput =
  | {
      kind: 'updatePantry';
      itemId: number;
      patch: PatchPantryInput;
    }
  | {
      kind: 'updateChecklist';
      itemId: number;
      patch: UpdateChecklistItemInput;
    }
  | {
      kind: 'addChecklist';
      input: AddChecklistItemInput;
    }
  | {
      kind: 'updateTask';
      itemId: number;
      patch: UpdateHouseholdTaskInput;
    }
  | {
      kind: 'togglePrep';
      itemId: number;
      isDone: boolean;
    };

export type OfflineMutation = OfflineMutationInput & {
  id: string;
  createdAt: string;
};

const STORAGE_KEY = 'onestopmealprep:offlineQueue';

export function loadOfflineQueue(): OfflineMutation[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineMutation[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(queue: OfflineMutation[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueueOfflineMutation(
  mutation: OfflineMutationInput,
): OfflineMutation[] {
  const current = loadOfflineQueue();
  const next: OfflineMutation[] = [
    ...current,
    {
      ...mutation,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    } as OfflineMutation,
  ];
  saveOfflineQueue(next);
  return next;
}
