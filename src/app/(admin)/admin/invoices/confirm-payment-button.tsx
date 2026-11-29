"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirmPaymentAction } from "@/modules/invoices/actions";

export function ConfirmPaymentButton({ invoiceId, labels }: { invoiceId: string; labels: { confirm: string; question: string; errors: Record<string, string> } }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(labels.question)) return;
          start(async () => {
            const r = await confirmPaymentAction(invoiceId);
            if (!r.ok) setError(labels.errors[r.error] ?? r.error);
            router.refresh();
          });
        }}
        className="h-8 whitespace-nowrap rounded-md bg-green-600 px-3 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
        data-testid="confirm-payment"
      >
        ✓ {labels.confirm}
      </button>
      {error && (
        <span role="alert" className="text-xs text-red-600">
          {error}
        </span>
      )}
    </span>
  );
}
