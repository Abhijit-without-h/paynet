import type { Metadata } from "next";
import { OpsView } from "./ops-view";

export const metadata: Metadata = {
  title: "Operations · PayNet",
  description:
    "Bank simulator controls and clearing figures for the PayNet demo. No real money is transferred.",
};

export default function OpsPage() {
  return <OpsView />;
}
