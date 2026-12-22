import { Compass } from "lucide-react";
import { Card } from "@/components/ui/card";

export function WelcomeEmptyState({ title, message }: { title: string; message: string }) {
  return <Card className="p-6 text-center sm:p-8"><Compass className="mx-auto size-8 text-brand-secondary" aria-hidden="true" /><h2 className="font-heading mt-3 text-lg font-bold text-text-primary">{title}</h2><p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-text-muted">{message}</p></Card>;
}
