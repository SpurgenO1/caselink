"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { Role } from "@/lib/schemas";

export type Me = {
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
    bureau: { id: string; code: string; name: string } | null;
    region: { id: string; code: string; name: string } | null;
  };
  clock: { now: string; offsetDays: number };
  badges: { overlaps: number; alerts: number };
};

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/me"), refetchInterval: 30_000 });
}
