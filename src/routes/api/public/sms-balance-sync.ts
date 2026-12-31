import { createFileRoute } from "@tanstack/react-router";
import { handleSmsBalanceSync } from "@/lib/sms-balance.server";

export const Route = createFileRoute("/api/public/sms-balance-sync")({
  server: { handlers: { GET: ({ request }) => handleSmsBalanceSync(request), POST: ({ request }) => handleSmsBalanceSync(request) } },
});