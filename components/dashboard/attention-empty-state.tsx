import { CheckCircle2 } from "lucide-react";

export function AttentionEmptyState({ className = "" }: { className?: string }) {
  return <div role="status" className={`flex flex-col items-center text-center ${className}`}>
    <CheckCircle2 className="size-8 text-success-strong" aria-hidden="true" />
    <h2 className="font-heading mt-3 font-bold text-text-primary">You&apos;re all caught up!</h2>
    <p className="mt-1 text-sm text-text-muted">There are no items requiring your attention at this time.</p>
  </div>;
}
