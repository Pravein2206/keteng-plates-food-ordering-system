// "All orders by payment status" ring for the sales report.
// The list beside it gives every number, so the colours are never the only clue.
import { PAYMENT_STATUS_LABELS, type PaymentStatus } from "@/lib/payment-receipt";

const SEGMENTS: { status: PaymentStatus; colour: string }[] = [
  { status: "verified", colour: "#2f8f63" },
  { status: "pending_review", colour: "#d9962b" },
  { status: "awaiting_receipt", colour: "#4a86c5" },
  { status: "rejected", colour: "#b5482a" },
];

const RADIUS = 42;
const LENGTH = 2 * Math.PI * RADIUS;

export function OrderStatusDonut({ counts }: { counts: Record<PaymentStatus, number> }) {
  const total = SEGMENTS.reduce((sum, { status }) => sum + counts[status], 0);
  const visible = SEGMENTS.filter(({ status }) => counts[status] > 0);
  const gap = visible.length > 1 ? 2 : 0;

  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-x-8 gap-y-4">
      <svg viewBox="0 0 110 110" className="size-40 shrink-0" aria-hidden="true">
        <circle cx="55" cy="55" r={RADIUS} fill="none" stroke="#f3efe7" strokeWidth="14" />
        <g transform="rotate(-90 55 55)">
          {visible.map(({ status, colour }, index) => {
            const before = visible.slice(0, index).reduce((sum, segment) => sum + counts[segment.status], 0);
            const length = Math.max(1, (counts[status] / total) * LENGTH - gap);
            return (
              <circle
                key={status}
                cx="55"
                cy="55"
                r={RADIUS}
                fill="none"
                stroke={colour}
                strokeWidth="14"
                strokeDasharray={`${length} ${LENGTH - length}`}
                strokeDashoffset={-(before / total) * LENGTH}
              />
            );
          })}
        </g>
        <text x="55" y="56" textAnchor="middle" fontSize={total > 9_999 ? 17 : 22} fontWeight="700" fill="#18352b">
          {total}
        </text>
        <text x="55" y="69" textAnchor="middle" fontSize="8.5" fill="#496257">
          {total === 1 ? "order" : "orders"}
        </text>
      </svg>
      <ul className="min-w-44 flex-1 text-sm">
        {SEGMENTS.map(({ status, colour }) => (
          <li key={status} className="flex items-center gap-2 py-1.5">
            <span aria-hidden="true" className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: colour }} />
            <span className="flex-1">
              {PAYMENT_STATUS_LABELS[status]}
              {status === "verified" ? <span className="text-text-muted"> (counts as sales)</span> : null}
            </span>
            <span className="font-bold tabular-nums">{counts[status]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
