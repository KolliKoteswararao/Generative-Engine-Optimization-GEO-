"use client";

import { MailCheck } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { sendMagicLink, signInWithGoogle, type LoginState } from "./actions";

export function LoginForm({ next, initialError }: { next: string; initialError?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(sendMagicLink, { status: "idle" });

  if (state.status === "sent") {
    return (
      <div role="status" className="mt-8 rounded-card border border-line bg-surface-1 p-5">
        <MailCheck className="size-5 text-positive" aria-hidden="true" />
        <p className="mt-3 text-sm font-medium">Check your inbox</p>
        <p className="mt-1 text-sm text-muted">
          We sent a sign-in link to <span className="text-fg">{state.email}</span>. It works once and expires in an hour.
        </p>
      </div>
    );
  }

  const error = state.status === "error" ? state : initialError ? { message: initialError, field: undefined } : null;

  return (
    <div className="mt-8 grid gap-4">
      <form action={action} className="grid gap-4" noValidate>
        <input type="hidden" name="next" value={next} />
        <Field
          name="email"
          type="email"
          label="Work email"
          placeholder="you@company.com"
          autoComplete="email"
          required
          error={error?.field === "email" ? error.message : undefined}
        />
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Sending link…" : "Email me a sign-in link"}
        </Button>
      </form>
      <div className="flex items-center gap-3 text-xs text-subtle" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        or
        <span className="h-px flex-1 bg-line" />
      </div>
      <form action={signInWithGoogle}>
        <input type="hidden" name="next" value={next} />
        <Button type="submit" variant="secondary" size="lg" className="w-full">
          Continue with Google
        </Button>
      </form>
      {error && error.field !== "email" && (
        <p role="alert" className="rounded-control border border-danger/30 bg-danger/5 px-3 py-2.5 text-sm text-fg">
          {error.message}
        </p>
      )}
    </div>
  );
}
