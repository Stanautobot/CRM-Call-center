import { cn } from "@/lib/cn";
import type { ButtonHTMLAttributes } from "react";

type Variant = "default" | "outline" | "ghost" | "destructive";
const variants: Record<Variant, string> = {
  default: "bg-stone-900 text-white hover:bg-stone-800",
  outline: "border border-stone-300 bg-white hover:bg-stone-50",
  ghost: "hover:bg-stone-100",
  destructive: "bg-red-600 text-white hover:bg-red-700",
};

export function Button({
  variant = "default",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={cn(
        "inline-flex h-9 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-400",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
