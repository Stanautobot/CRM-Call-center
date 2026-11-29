"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirmPaymentAction } from "@/modules/invoices/actions";

/** Nur Administrator: Zahlungseingang einer Rechnung bestätigen → Lead „Bestellung“ (Rückfrage vorher). */
export function ConfirmPaymentButton({
  invoiceId,
  question,
  labels,
  onDone,
}: {
  invoiceId: string;
  question: string;
  labels: { confirm: string; errors: Record<string, string> };
  onDone?: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(question)) return;
          start(async () => {
            const r = await confirmPaymentAction(invoiceId);
            if (!r.ok) setError(labels.errors[r.error] ?? r.error);
            router.refresh();
            onDone?.();
          });
        }}
        className="mt-1 h-7 whitespace-nowrap rounded-md bg-green-600 px-2 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50"
        data-testid="confirm-payment"
      >
        💶 {labels.confirm}
      </button>
      {error && (
        <span role="alert" className="text-xs text-red-600">
          {error}
        </span>
      )}
    </span>
  );
}
