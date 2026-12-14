import { useId } from "react";
import { cn } from "@/lib/utils";

interface FieldProps extends React.ComponentProps<"input"> {
  label: string;
  hint?: string;
  error?: string;
}

/** Labelled input. Placeholders only show format; the label always stays visible. */
export function Field({ label, hint, error, className, id, ...props }: FieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = `${inputId}-hint`;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={inputId} className="text-[13px] font-medium text-muted">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={hint || error ? hintId : undefined}
        className={cn(
          "h-10 w-full rounded-control border border-line bg-surface-2 px-3 text-sm text-fg placeholder:text-subtle",
          "transition-[border-color,background-color] duration-100 hover:border-line-strong",
          "focus-visible:border-accent/60 focus-visible:bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25",
          error && "border-danger/60",
          className,
        )}
        {...props}
      />
      {(error || hint) && (
        <p id={hintId} className={cn("text-xs", error ? "text-danger" : "text-subtle")}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
