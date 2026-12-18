// On-device semantic search failed its release evaluation (docs/decisions.md, DEC-09) and
// is not part of the static demo. This stands in for lib/reviewlens/device-client.ts so
// the demo never starts the model worker or downloads the model.
import type { Review } from "@/lib/reviewlens/types";

export type DeviceProgress = { message: string; indexed?: number };
export type DeviceHit = { reviewId: string; quote: string; score: number };

export class DeviceSearch {
  cancel() {}
  // Same call signature as the real client; only the action matters here.
  async run(
    action: "status" | "index" | "search" | "clear",
    ...context: [string, Review[], ((value: DeviceProgress) => void)?, string?, string[]?]
  ): Promise<{ indexed: number; hits: DeviceHit[] }> {
    void context;
    if (action === "status" || action === "clear") return { indexed: 0, hits: [] };
    throw Error(
      "On-device semantic search failed its release evaluation and is not part of the static demo.",
    );
  }
}
