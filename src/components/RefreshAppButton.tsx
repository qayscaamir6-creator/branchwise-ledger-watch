import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { refreshApp } from "@/lib/pwa";

export function RefreshAppButton() {
  const [busy, setBusy] = useState(false);

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={busy}
      aria-label="Cusboonaysii"
      title="Cusboonaysii 🔄"
      data-testid="refresh-app"
      onClick={() => {
        setBusy(true);
        void refreshApp();
      }}
      className="h-9 w-9 shrink-0 text-primary"
    >
      <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
    </Button>
  );
}
