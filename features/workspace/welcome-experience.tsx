"use client";

import { useState, useTransition } from "react";
import { HandHeart } from "lucide-react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import type { WelcomeRole } from "./welcome-content";
import { welcomeContent } from "./welcome-content";
import { dismissFirstLoginWelcome } from "./welcome-preferences-actions";

export function WelcomeExperience({ firstName, role }: { firstName: string; role: WelcomeRole }) {
  const router = useRouter();
  const [visible, setVisible] = useState(true);
  const [pending, startTransition] = useTransition();
  const copy = welcomeContent(role);
  if (!visible) return null;
  return <Card className="p-5 sm:p-6">
    <div className="text-center"><HandHeart className="mx-auto size-9 text-brand-secondary" aria-hidden="true" /><h2 className="font-heading mt-3 text-2xl font-bold text-text-primary">{copy.title}, {firstName}</h2></div>
    <div className="mt-5 space-y-4 text-left">
      <p className="text-sm leading-6 text-text-secondary">{copy.intro}</p>
      <div><h3 className="font-heading text-base font-bold text-text-primary">A few helpful next steps</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-text-secondary">{copy.nextSteps.map((step) => <li key={step}>{step}</li>)}</ul></div>
      <blockquote className="border-l-2 border-brand-secondary pl-4 text-sm italic leading-6 text-text-secondary">“Therefore encourage one another and build one another up, just as you are doing.”<footer className="mt-1 text-xs not-italic text-text-muted">1 Thessalonians 5:11 (ESV)</footer></blockquote>
    </div>
    <div className="mt-5 flex justify-end"><button type="button" disabled={pending} onClick={() => startTransition(async () => { const result = await dismissFirstLoginWelcome(); if ("success" in result && result.success) { setVisible(false); router.refresh(); } })} className="inline-flex min-h-10 items-center rounded-md bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-primary/90 disabled:opacity-60">{pending ? "Saving…" : "Get Started"}</button></div>
  </Card>;
}
