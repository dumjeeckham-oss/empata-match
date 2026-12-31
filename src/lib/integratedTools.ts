const productionKpiUrl = "https://dongbaek-kpi-supervision-production.dong100center.workers.dev/";

function trustedHttpsUrl(value: string, fallback: string) {
  try {
    const url = new URL(value.trim() || fallback);
    return url.protocol === "https:" ? url.toString() : fallback;
  } catch {
    return fallback;
  }
}

export const KPI_APP_URL = trustedHttpsUrl(String(import.meta.env.VITE_KPI_APP_URL ?? ""), productionKpiUrl);
export const CASE_MANAGEMENT_SCALE_URL = "https://misty-glitter-abb5.dong100center.workers.dev/";
