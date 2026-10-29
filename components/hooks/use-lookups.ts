"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { Role } from "@/lib/schemas";

export type Lookups = {
  bureaus: { id: string; code: string; name: string }[];
  regions: { id: string; code: string; name: string }[];
  officers: { id: string; name: string; role: Role; bureauId: string | null; regionId: string | null }[];
  categories: string[];
  sources: string[];
  issueTypes: string[];
  remedies: string[];
};

export function useLookups() {
  return useQuery({ queryKey: ["lookups"], queryFn: () => api<Lookups>("/lookups"), staleTime: 5 * 60_000 });
}
