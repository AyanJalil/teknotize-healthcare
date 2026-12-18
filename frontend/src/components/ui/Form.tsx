import {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
  forwardRef,
  useId,
} from 'react';
import clsx from 'clsx';

const control =
  'w-full rounded-md border border-stroke bg-white px-3 text-sm text-black outline-none transition placeholder:text-body/60 focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:bg-whiten';

interface FieldProps {
  label?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  className?: string;
}

const Wrap = ({
  id,
  label,
  required,
  error,
  hint,
  className,
  children,
}: FieldProps & { id: string; children: ReactNode }) => (
  <div className={clsx('flex flex-col gap-1.5', className)}>
    {label && (
      <label htmlFor={id} className="text-sm font-medium text-black">
        {label}
        {required && <span className="ml-0.5 text-danger">*</span>}
      </label>
    )}
    {children}
    {error ? (
      <p className="text-xs text-danger">{error}</p>
    ) : hint ? (
      <p className="text-xs text-body">{hint}</p>
    ) : null}
  </div>
);

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & FieldProps>(
  ({ label, required, error, hint, className, id, ...rest }, ref) => {
    const auto = useId();
    const fid = id ?? auto;
    return (
      <Wrap id={fid} label={label} required={required} error={error} hint={hint} className={className}>
        <input
          ref={ref}
          id={fid}
          required={required}
          aria-invalid={!!error}
          className={clsx(control, 'h-10', error && 'border-danger')}
          {...rest}
        />
      </Wrap>
    );
  },
);
Input.displayName = 'Input';

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & FieldProps & { placeholder?: string }
>(({ label, required, error, hint, className, id, placeholder, children, ...rest }, ref) => {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Wrap id={fid} label={label} required={required} error={error} hint={hint} className={className}>
      <select ref={ref} id={fid} required={required} className={clsx(control, 'h-10 pr-8')} {...rest}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {children}
      </select>
    </Wrap>
  );
});
Select.displayName = 'Select';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & FieldProps>(
  ({ label, required, error, hint, className, id, rows = 3, ...rest }, ref) => {
    const auto = useId();
    const fid = id ?? auto;
    return (
      <Wrap id={fid} label={label} required={required} error={error} hint={hint} className={className}>
        <textarea ref={ref} id={fid} rows={rows} required={required} className={clsx(control, 'py-2')} {...rest} />
      </Wrap>
    );
  },
);
Textarea.displayName = 'Textarea';

export const SearchInput = ({
  value,
  onChange,
  placeholder = 'Search…',
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) => (
  <div className={clsx('relative', className)}>
    <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-body" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
      <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.45 4.39l3.08 3.08a.75.75 0 11-1.06 1.06l-3.08-3.08A7 7 0 012 9z" clipRule="evenodd" />
    </svg>
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className={clsx(control, 'h-10 pl-9')}
    />
  </div>
);
