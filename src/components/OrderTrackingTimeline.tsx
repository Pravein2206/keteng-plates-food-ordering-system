import {
  CUSTOMER_PROGRESS_STAGES,
  getCustomerProgressStage,
  getFulfillmentStatusLabel,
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
  const isOrderComplete = activeStage === "delivered";

  return (
    <section
      aria-labelledby="order-progress-heading"
      className="rounded-3xl border border-border bg-surface p-4 shadow-card sm:p-6"
    >
      <header className="mb-4">
        <h2 id="order-progress-heading" className="text-xl font-bold text-[#143f31]">
          Order progress
        </h2>
        <p className="mt-1 text-sm font-semibold text-[#496257]">
          Payment status: {getPaymentTrackingLabel(paymentStatus)}
          {activeStage === "payment_confirmed" ? ` · ${getFulfillmentStatusLabel(fulfillmentStatus)}` : null}
        </p>
      </header>
      <ol aria-label="Order progress stages" className="relative space-y-1 before:absolute before:inset-y-6 before:left-7 before:w-px before:bg-border">
        {CUSTOMER_PROGRESS_STAGES.map((stage, index) => {
          const isCurrent = index === activeIndex;
          const isComplete = index < activeIndex || (isCurrent && isOrderComplete);
          return (
            <li
              key={stage.id}
              aria-current={isCurrent ? "step" : undefined}
              className={`relative grid min-h-12 grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1 sm:grid-cols-[2rem_minmax(0,1fr)_auto] rounded-xl px-3 py-2 transition-colors duration-200 sm:gap-x-3 ${
                isCurrent ? "bg-[#edf5ef] text-brand-green-dark" : "text-text-muted"
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold transition-colors duration-200 ${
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
                <span className="state-enter col-start-2 justify-self-start rounded-full bg-surface px-2 py-1 text-xs sm:col-start-3 font-semibold text-brand-green-dark">
                  {isOrderComplete ? "Completed" : "Current"}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
      {isOrderComplete ? (
        <div role="status" className="state-enter mt-4 flex items-center gap-3 rounded-2xl border border-[#b9d8c3] bg-[#edf5ef] p-4 text-brand-green-dark">
          <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-green font-bold text-white">✓</span>
          <p className="text-sm leading-relaxed font-semibold">Thanks for ordering from Keteng Plates. Enjoy your meal!</p>
        </div>
      ) : null}
    </section>
  );
}
