import { toast } from 'react-toastify';

export const toastSuccess = (msg: string) => toast.success(msg);

export const toastError = (e: unknown) =>
  toast.error(e instanceof Error ? e.message : String(e ?? 'Something went wrong'));
