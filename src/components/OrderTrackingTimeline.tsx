import {
  CUSTOMER_PROGRESS_STAGES,
  getCustomerProgressStage,
  getPaymentTrackingLabel,
  type FulfillmentStatus,
} from "@/lib/order-tracking";
import type { PaymentStatus } from "@/lib/payment-receipt";

export function OrderTrackingTimeline({
  paymentStatus,
  fulfillmentStatus,
}: {
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
}) {
  const activeStage = getCustomerProgressStage(paymentStatus, fulfillmentStatus);
  const activeIndex = CUSTOMER_PROGRESS_STAGES.findIndex((stage) => stage.id === activeStage);
  const isOrderComplete = activeStage === "received_by_customer";

  return (
    <section
      aria-labelledby="order-progress-heading"
      className="rounded-3xl border border-[#d8d0c3] bg-white p-5 sm:p-6"
    >
      <header className="mb-4">
        <h2 id="order-progress-heading" className="text-xl font-bold text-[#143f31]">
          Order progress
        </h2>
        <p className="mt-1 text-sm font-semibold text-[#496257]">
          Payment status: {getPaymentTrackingLabel(paymentStatus)}
        </p>
      </header>
      <ol aria-label="Order progress stages" className="space-y-3">
        {CUSTOMER_PROGRESS_STAGES.map((stage, index) => {
          const isCurrent = index === activeIndex;
          const isComplete = index < activeIndex || (isCurrent && isOrderComplete);
          return (
            <li
              key={stage.id}
              aria-current={isCurrent ? "step" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 ${
                isCurrent ? "bg-[#edf5ef] text-[#143f31]" : "text-[#627269]"
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                  isComplete
                    ? "bg-[#1d5b45] text-white"
                    : isCurrent
                      ? "border-2 border-[#1d5b45] bg-white text-[#1d5b45]"
                      : "border border-[#d8d0c3] bg-white"
                }`}
              >
                {isComplete ? "✓" : index + 1}
              </span>
              <span className={isCurrent ? "font-bold" : "font-medium"}>{stage.label}</span>
              {isCurrent ? (
                <span className="ml-auto text-xs font-semibold">
                  {isOrderComplete ? "Completed" : "Current"}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
      {isOrderComplete ? (
        <p className="mt-4 rounded-xl bg-[#edf5ef] px-3 py-2 text-sm text-[#143f31]">
          Thanks for ordering from Keteng Plates. Enjoy your meal!
        </p>
      ) : null}
    </section>
  );
}
