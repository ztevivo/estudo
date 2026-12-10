import { cn } from '@/lib/utils';

interface NumpadProps {
  /** Raw digit string representing the amount in cents, e.g. "1250" = R$ 12,50 */
  value: string;
  onChange: (value: string) => void;
  /** Max number of digits (cents included). Default allows up to R$ 999.999,99 */
  maxLength?: number;
}

export function Numpad({ value, onChange, maxLength = 8 }: NumpadProps) {
  const handleDigit = (digits: string) => {
    // Remove leading zeros as new digits come in, but keep a single "0" when empty
    const cleaned = (value === '0' ? '' : value) + digits;
    const trimmed = cleaned.replace(/^0+(?=\d)/, '');
    if (trimmed.length > maxLength) return;
    onChange(trimmed || '0');
  };

  const handleBackspace = () => {
    const newValue = value.slice(0, -1);
    onChange(newValue || '0');
  };

  const keys: { key: string; label: string; isAction?: boolean; action?: () => void }[] = [
    { key: '1', label: '1' },
    { key: '2', label: '2' },
    { key: '3', label: '3' },
    { key: '4', label: '4' },
    { key: '5', label: '5' },
    { key: '6', label: '6' },
    { key: '7', label: '7' },
    { key: '8', label: '8' },
    { key: '9', label: '9' },
    { key: '00', label: '00' },
    { key: '0', label: '0' },
    { key: 'backspace', label: '⌫', isAction: true, action: handleBackspace },
  ];

  return (
    <div className="grid grid-cols-3 gap-3 w-full max-w-sm">
      {keys.map(({ key, label, isAction, action }) => (
        <button
          key={key}
          type="button"
          className={cn(
            'py-4 text-headline-md font-headline rounded-xl transition-all active:scale-90',
            isAction
              ? 'bg-error-container/30 text-error hover:bg-error-container flex items-center justify-center'
              : 'bg-surface-container-low text-on-surface hover:bg-primary-fixed-dim/30'
          )}
          onClick={() => (action ? action() : handleDigit(key))}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
