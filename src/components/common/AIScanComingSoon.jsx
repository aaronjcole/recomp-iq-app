import { Camera } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function AIScanComingSoon({ bodyComposition = false, onClose = undefined }) {
  return (
    <Card className="border-line bg-panel">
      <CardContent className="space-y-2 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Camera className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <h2 className="font-medium">{bodyComposition ? "AI body-composition scans" : "AI food-photo scans"}</h2>
          <span className="rounded-full border border-line px-2 py-1 text-xs text-muted-foreground">Coming soon</span>
        </div>
        <p className="text-sm text-muted-foreground">
          Photo uploads and AI scan analysis are unavailable in this release and are not included with Premium.
          {bodyComposition ? " On-device photo comparisons are still available below." : " Use barcode scanning, food search, or manual entry instead."}
        </p>
        {onClose && <Button variant="outline" className="min-h-11 border-line" onClick={onClose}>Close</Button>}
      </CardContent>
    </Card>
  );
}
