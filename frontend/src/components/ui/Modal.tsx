import { ReactNode } from 'react';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import clsx from 'clsx';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: ReactNode;
  footer?: ReactNode;
}

const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' };

const Modal = ({ open, onClose, title, description, size = 'md', children, footer }: ModalProps) => (
  <Dialog open={open} onClose={onClose} className="relative z-9999">
    <div className="fixed inset-0 bg-black/40" aria-hidden="true" />
    <div className="fixed inset-0 overflow-y-auto">
      <div className="flex min-h-full items-start justify-center p-4 sm:items-center">
        <DialogPanel className={clsx('w-full rounded-lg bg-white shadow-default', widths[size])}>
          <div className="flex items-start justify-between gap-4 border-b border-stroke px-6 py-4">
            <div>
              <DialogTitle className="text-lg font-semibold text-black">{title}</DialogTitle>
              {description && <p className="mt-0.5 text-sm text-body">{description}</p>}
            </div>
            <button
              onClick={onClose}
              className="rounded p-1 text-body hover:bg-whiten hover:text-black"
              aria-label="Close"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
          <div className="max-h-[70vh] overflow-y-auto px-6 py-5">{children}</div>
          {footer && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-stroke px-6 py-4">{footer}</div>
          )}
        </DialogPanel>
      </div>
    </div>
  </Dialog>
);

export default Modal;
