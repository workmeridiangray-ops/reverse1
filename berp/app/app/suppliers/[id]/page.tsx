import type { Metadata } from "next";
import { MasterPage } from "@/components/master";
export const metadata: Metadata = { title: "Supplier" };
export default function Page(p: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <MasterPage table="suppliers" entity="supplier" editors={["owner","manager","purchasing"]} {...p} />;
}
