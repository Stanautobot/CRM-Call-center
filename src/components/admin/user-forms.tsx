"use client";

import { useActionState } from "react";
import { createUserAction, resetPasswordAction, changePasswordAction } from "@/modules/users/actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

function Secret({ text, value }: { text: string; value: string }) {
  return (
    <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
      <p>{text}</p>
      <p className="mt-1 select-all font-mono text-lg" data-testid="shown-password">
        {value}
      </p>
    </div>
  );
}

export function CreateUserForm({
  labels,
  roles,
}: {
  labels: { name: string; email: string; role: string; extension: string; create: string; initialPassword: string; errors: Record<string, string> };
  roles: Record<string, string>;
}) {
  const [state, action, pending] = useActionState(createUserAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor="u-name">{labels.name}</Label>
          <Input id="u-name" name="name" required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="u-email">{labels.email}</Label>
          <Input id="u-email" name="email" type="email" required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="u-role">{labels.role}</Label>
          <select id="u-role" name="role" defaultValue="AGENT" className="h-9 w-full rounded-md border border-stone-300 bg-white px-2 text-sm">
            {Object.entries(roles).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="u-ext">{labels.extension}</Label>
          <Input id="u-ext" name="extension" />
        </div>
      </div>
      <Button type="submit" disabled={pending}>
        {labels.create}
      </Button>
      {state?.error && (
        <p role="alert" className="text-sm text-red-600">
          {labels.errors[state.error] ?? state.error}
        </p>
      )}
      {state?.password && <Secret text={labels.initialPassword.replace("{email}", state.email ?? "")} value={state.password} />}
    </form>
  );
}

export function ResetPasswordForm({ userId, labels }: { userId: string; labels: { resetPassword: string; newPassword: string } }) {
  const [state, action, pending] = useActionState(resetPasswordAction, undefined);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="userId" value={userId} />
      <button type="submit" disabled={pending} className="text-xs underline">
        {labels.resetPassword}
      </button>
      {state?.password && <Secret text={labels.newPassword} value={state.password} />}
    </form>
  );
}

export function ChangePasswordForm({
  labels,
}: {
  labels: { current: string; next: string; repeat: string; save: string; saved: string; errors: Record<string, string> };
}) {
  const [state, action, pending] = useActionState(changePasswordAction, undefined);
  return (
    <form action={action} className="max-w-sm space-y-3">
      {(["current", "next", "repeat"] as const).map((f) => (
        <div key={f} className="space-y-1">
          <Label htmlFor={`pw-${f}`}>{labels[f]}</Label>
          <Input id={`pw-${f}`} name={f} type="password" required autoComplete={f === "current" ? "current-password" : "new-password"} />
        </div>
      ))}
      <Button type="submit" disabled={pending}>
        {labels.save}
      </Button>
      {state?.error && (
        <p role="alert" className="text-sm text-red-600">
          {labels.errors[state.error] ?? state.error}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="text-sm text-green-700">
          {labels.saved}
        </p>
      )}
    </form>
  );
}
