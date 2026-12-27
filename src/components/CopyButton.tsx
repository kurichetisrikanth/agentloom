import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

/** Copies a text and says so on the button. `label` is read out, and shown unless `small`. */
export function CopyButton(p: {
  text: string;
  label: string;
  small?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const Icon = copied ? Check : Copy;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(p.text);
      setCopied(true);
    } catch {
      toast.error('The browser did not allow copying. Select the text and copy it yourself.');
    }
  };
  return (
    <button
      type="button"
      aria-label={copied ? 'Copied' : p.label}
      title={p.small ? p.label : undefined}
      disabled={p.disabled}
      onClick={copy}
      className={cn(
        'flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-raised px-3 text-[13px] font-medium disabled:opacity-45',
        p.small && 'size-7 justify-center bg-transparent p-0 text-muted hover:text-text',
        p.className,
      )}
    >
      <Icon size={14} aria-hidden /> {!p.small && (copied ? 'Copied' : p.label)}
    </button>
  );
}
