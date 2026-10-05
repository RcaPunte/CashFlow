import { create } from 'zustand';

/**
 * Minimal toast layer standing in for the app's transient
 * `CupertinoAlertDialog` messages (project_docs.md §1.2).
 *
 * The Flutter repositories mostly swallow errors (project_docs.md §3.5.6 #2);
 * the React data layer always rethrows, and this is where those errors surface.
 */
export type ToastVariant = 'default' | 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  duration: number;
}

interface ToastState {
  toasts: ToastItem[];
  push: (toast: Omit<ToastItem, 'id'>) => string;
  dismiss: (id: string) => void;
}

let counter = 0;

function nextId() {
  counter += 1;
  return `toast-${counter}-${Date.now()}`;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (toast) => {
    const id = nextId();
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }));
    return id;
  },
  dismiss: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

interface ToastOptions {
  title: string;
  description?: string;
  variant?: ToastVariant;
  /** ms before auto-dismiss; `0` keeps it until dismissed manually. */
  duration?: number;
}

/** Fire-and-forget toast helper usable outside React components. */
export function toast({ title, description, variant = 'default', duration = 4500 }: ToastOptions) {
  return useToastStore.getState().push({ title, description, variant, duration });
}

export const toastSuccess = (title: string, description?: string) =>
  toast({ title, description, variant: 'success' });

export const toastError = (title: string, description?: string) =>
  toast({ title, description, variant: 'error' });

/** Normalise any thrown value into a readable message. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return 'Something went wrong.';
}
