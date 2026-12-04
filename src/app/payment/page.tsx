import type { Metadata } from "next";
import { SavedOrderPayment } from "@/components/SavedOrderPayment";

export const metadata: Metadata = {
  title: "Pay for your order · Keteng Plates",
};

export default function PaymentPage() {
  return <SavedOrderPayment />;
}
