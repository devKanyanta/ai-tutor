import { useId, useState } from 'react';
import { AlertCircle, Check, Eye, EyeOff } from 'lucide-react';

const INPUT = 'w-full rounded-lg border border-ink-300 bg-white px-4 py-3 text-sm focus:border-board-500 focus:outline-none focus:ring-2 focus:ring-board-500/20';

interface TextFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
}

export const TextField: React.FC<TextFieldProps> = ({ label, value, onChange, hint, ...rest }) => {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink-800">{label}</label>
      <input {...rest} id={id} value={value} onChange={(e) => onChange(e.target.value)} className={INPUT} aria-describedby={hint ? `${id}-hint` : undefined} />
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-ink-500">{hint}</p>}
    </div>
  );
};

interface PasswordFieldProps extends Omit<TextFieldProps, 'type'> {
  /** Choosing a password rather than typing an existing one. */
  isNew?: boolean;
}

export const PasswordField: React.FC<PasswordFieldProps> = ({ label, value, onChange, hint, isNew = false, ...rest }) => {
  const id = useId();
  const [shown, setShown] = useState(false);
  const help = hint ?? (isNew ? 'At least 8 characters.' : undefined);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink-800">{label}</label>
      <div className="relative">
        <input
          {...rest} id={id} type={shown ? 'text' : 'password'} required minLength={isNew ? 8 : 1} maxLength={200}
          autoComplete={isNew ? 'new-password' : 'current-password'} value={value} onChange={(e) => onChange(e.target.value)}
          className={`${INPUT} pr-12`} aria-describedby={help ? `${id}-hint` : undefined}
        />
        <button
          type="button" onClick={() => setShown((s) => !s)} aria-pressed={shown} aria-label={shown ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-1 flex items-center rounded-md px-2.5 text-ink-500 hover:text-ink-900"
        >
          {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {help && <p id={`${id}-hint`} className="mt-1 text-xs text-ink-500">{help}</p>}
    </div>
  );
};

export const ErrorNote: React.FC<{ children: React.ReactNode }> = ({ children }) => children ? (
  <div role="alert" className="flex items-start gap-2 rounded-lg bg-clay-50 px-3 py-2.5 text-sm text-clay-700">
    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{children}</span>
  </div>
) : null;

export const DoneNote: React.FC<{ children: React.ReactNode }> = ({ children }) => children ? (
  <div role="status" className="flex items-start gap-2 rounded-lg bg-board-50 px-3 py-2.5 text-sm text-board-800">
    <Check className="mt-0.5 h-4 w-4 shrink-0" /> <span>{children}</span>
  </div>
) : null;
