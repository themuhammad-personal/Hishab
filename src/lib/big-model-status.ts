/** Whether the big model has been downloaded on this device (status lines only;
 *  kept dependency-free so Settings does not pull the model code into the main bundle). */
export const BIG_MODEL_READY_KEY = "hishab:big-model-ready";
export function bigModelDownloaded(): boolean {
  try { return localStorage.getItem(BIG_MODEL_READY_KEY) === "1"; } catch { return false; }
}
