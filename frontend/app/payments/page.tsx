"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { LoadingLines, Notice, PageFrame } from "@/components/ui";
import { PaymentView } from "./payment-view";

export default function PaymentPage() {
  return (
    <Suspense
      fallback={
        <PageFrame title="Receipt">
          <LoadingLines label="Opening the receipt" />
        </PageFrame>
      }
    >
      <ReceiptFromQuery />
    </Suspense>
  );
}

function ReceiptFromQuery() {
  const params = useSearchParams();
  const id = params.get("id")?.trim() ?? "";

  if (!id) {
    return (
      <PageFrame title="Receipt">
        <Notice tone="error" role="alert">
          This receipt link has no payment reference. Open a receipt from your
          payments list.
        </Notice>
      </PageFrame>
    );
  }

  return <PaymentView id={id} />;
}
