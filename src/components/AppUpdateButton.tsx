import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { updateApplication } from "@/lib/pwa";

export function AppUpdateButton() {
  const [updating, setUpdating] = useState(false);
  const update = async () => {
    if (!window.confirm("App-ka ma cusboonaysiinaysaa? Wixii aanad weli dirin marka hore kaydi.")) return;
    setUpdating(true);
    try {
      await updateApplication();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "App-ka lama cusboonaysiin. Mar kale isku day.");
      setUpdating(false);
    }
  };
  return (
    <Button type="button" variant="outline" size="sm" disabled={updating} onClick={() => void update()} className="gap-1.5 whitespace-nowrap">
      <RefreshCw className={`h-4 w-4 ${updating ? "animate-spin motion-reduce:animate-none" : ""}`} />
      {updating ? "Waa la cusboonaysiinayaa…" : "Cusboonaysii App-ka"}
    </Button>
  );
}