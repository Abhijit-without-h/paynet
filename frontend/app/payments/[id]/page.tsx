import { Suspense } from "react";
import { LoadingLines, PageFrame } from "@/components/ui";
import { PaymentView } from "./payment-view";

export default function PaymentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <PageFrame title="Receipt">
          <LoadingLines label="Opening the receipt" />
        </PageFrame>
      }
    >
      {params.then(({ id }) => (
        <PaymentView id={id} />
      ))}
    </Suspense>
  );
}
