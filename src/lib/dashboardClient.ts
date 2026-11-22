import type { BrokerFilter, DashboardData } from "@/types/trading212";

export async function fetchDashboardData(broker: BrokerFilter, force = false): Promise<DashboardData> {
  const res = await fetch(`/api/portfolio?broker=${broker}${force ? "&force=true" : ""}`);
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw new Error(error.details || error.error || "Error al cargar datos del portfolio");
  }
  return res.json();
}
