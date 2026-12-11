"use client";

import { Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { Input } from "./input";

export function clearSearchHref(currentHref: string, fields: Iterable<[string, string]>) {
  const url = new URL(currentHref);
  for (const [key, value] of fields) {
    if (key !== "q") {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
  }
  url.searchParams.delete("q");
  return `${url.pathname}${url.search}`;
}

export function ClearableSearchInput({ id, label, initialValue = "", placeholder, showIcon = true, value: controlledValue, onValueChange }: { id?: string; label: string; initialValue?: string; placeholder: string; showIcon?: boolean; value?: string; onValueChange?: (value: string) => void }) {
  const [draft, setDraft] = useState({ initialValue, value: initialValue });
  const value = controlledValue ?? (draft.initialValue === initialValue ? draft.value : initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  function clearSearch() {
    if (onValueChange) {
      onValueChange("");
      inputRef.current?.focus();
      return;
    }
    setDraft({ initialValue, value: "" });
    const form = inputRef.current?.form;
    const fields = form ? Array.from(new FormData(form)).filter((entry): entry is [string, string] => typeof entry[1] === "string") : [];
    router.replace(clearSearchHref(window.location.href, fields));
    inputRef.current?.focus();
  }

  return <div className="relative min-w-0 flex-1">
    {showIcon ? <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden="true" /> : null}
    <Input ref={inputRef} id={id} name="q" aria-label={label} value={value} onChange={(event) => { if (onValueChange) onValueChange(event.target.value); else setDraft({ initialValue, value: event.target.value }); }} placeholder={placeholder} className={`h-11 min-w-0 ${showIcon ? "pl-10" : ""} ${value ? "pr-11" : ""}`} />
    {value ? <button type="button" aria-label={`Clear ${label.toLowerCase()}`} onClick={clearSearch} className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-md text-text-muted hover:bg-surface-muted hover:text-text-primary focus-visible:bg-surface-muted focus-visible:text-text-primary"><X className="size-4" aria-hidden="true" /></button> : null}
  </div>;
}
