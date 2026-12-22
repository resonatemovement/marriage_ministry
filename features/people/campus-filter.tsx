"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type PeopleCampusOption = { id: string; name: string };

export function CampusFilter({ campuses, selectedCampusId }: { campuses: PeopleCampusOption[]; selectedCampusId: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  if (!campuses.length) return null;

  function changeCampus(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === "all") {
      params.delete("campusId");
      document.cookie = "resonate-campus-filter=; Path=/; Max-Age=0; SameSite=Lax";
    } else {
      params.set("campusId", value);
      document.cookie = `resonate-campus-filter=${encodeURIComponent(value)}; Path=/; Max-Age=31536000; SameSite=Lax`;
    }
    router.push(`${pathname}${params.size ? `?${params.toString()}` : ""}`);
  }

  return <label className="flex min-w-48 items-center gap-2 text-sm font-medium text-text-secondary">
    <span className="whitespace-nowrap">Campus</span>
    <Select value={selectedCampusId ?? "all"} onValueChange={changeCampus}>
      <SelectTrigger aria-label="Campus filter" className="h-10 min-w-40 bg-white"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All Campuses</SelectItem>
        {campuses.map((campus) => <SelectItem key={campus.id} value={campus.id}>{campus.name}</SelectItem>)}
      </SelectContent>
    </Select>
  </label>;
}
