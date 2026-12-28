import PaymentReturnClient from "./payment-return-client";

export default async function PaymentReturnPage({
  searchParams
}: {
  searchParams: Promise<{ short_url?: string; payment_reference?: string }>;
}) {
  const params = await searchParams;
  return (
    <PaymentReturnClient
      shortUrl={params.short_url ?? ""}
      paymentReference={params.payment_reference ?? ""}
    />
  );
}
