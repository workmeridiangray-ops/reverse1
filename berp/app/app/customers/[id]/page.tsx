import type { Metadata } from "next";
import { MasterPage } from "@/components/master";
export const metadata: Metadata = { title: "Customer" };
export default function Page(p: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <MasterPage table="customers" entity="customer" editors={["owner","manager","sales"]} {...p} />;
}
