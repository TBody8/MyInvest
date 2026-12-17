import cron from "node-cron";
import { captureSnapshot } from "@/lib/snapshots";
import { loadOpportunityScreener } from "@/lib/opportunityScreener";
import { loadMarketBreadth } from "@/lib/marketBreadthServer";
import { runDailyTelegramRadarAlerts } from "@/lib/telegramRadarAlerts";

const globalForCron = globalThis as unknown as {
  cronJob: cron.ScheduledTask | undefined;
  radarPipelineJob: cron.ScheduledTask | undefined;
  isCronInitialized: boolean | undefined;
};

const CRON_EXPRESSION = process.env.SNAPSHOT_CRON || "0 21 * * *"; // 21:00 Europe/Madrid
// 16:35 hora de Nueva York (35 min tras el cierre oficial de NYSE, inmune a cambios de hora EE. UU./Europa)
const RADAR_PIPELINE_CRON = process.env.SCREENER_CRON || "35 16 * * 1-5";

function getTodayIsoInTimezone(timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "1970";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

export function initCronScheduler(): void {
  if (globalForCron.isCronInitialized) {
    return;
  }

  if (cron.validate(CRON_EXPRESSION)) {
    console.log(`[CRON] Inicializando snapshot automático: "${CRON_EXPRESSION}" (Europe/Madrid)`);
    globalForCron.cronJob = cron.schedule(
      CRON_EXPRESSION,
      async () => {
        console.log(`[CRON] [${new Date().toISOString()}] Ejecutando captura de snapshot diario...`);
        try {
          const result = await captureSnapshot();
          if (result.success) {
            console.log(`[CRON] Snapshot completado con éxito (ID: ${result.snapshotId})`);
          } else {
            console.error(`[CRON] Error al guardar snapshot:`, result.error);
          }
        } catch (err) {
          console.error(`[CRON] Error inesperado en cron job:`, err);
        }
      },
      { timezone: "Europe/Madrid" }
    );
  }

  // Pipeline encadenado post-cierre NYSE: Screener -> verificación día hábil -> Salud del Mercado -> Telegram
  if (cron.validate(RADAR_PIPELINE_CRON)) {
    console.log(`[CRON] Inicializando pipeline Radar+Telegram: "${RADAR_PIPELINE_CRON}" (America/New_York)`);
    globalForCron.radarPipelineJob = cron.schedule(
      RADAR_PIPELINE_CRON,
      async () => {
        const todayNy = getTodayIsoInTimezone("America/New_York");
        console.log(`[CRON] [${new Date().toISOString()}] Iniciando pipeline post-cierre (${todayNy})...`);
        try {
          const [screener, breadth] = await Promise.all([
            loadOpportunityScreener([], true),
            loadMarketBreadth(true),
          ]);
          console.log(
            `[CRON] Radar actualizado (${screener.counts.totalSetups} setups sobre ${screener.universeSize} valores; última vela: ${screener.lastBarDate || "N/D"})`
          );

          // Auto-saltar festivos de Wall Street si la última vela de SPY no es de hoy
          if (screener.lastBarDate && screener.lastBarDate !== todayNy) {
            console.log(
              `[CRON] Mercado NYSE cerrado hoy (${todayNy}; última vela ${screener.lastBarDate}). Omitiendo envío Telegram.`
            );
            return;
          }

          const tgRes = await runDailyTelegramRadarAlerts({
            preloadedScreener: screener,
            preloadedBreadth: breadth,
          });
          if (tgRes.sent.length > 0) {
            console.log(
              `[CRON] Alertas Telegram enviadas: ${tgRes.sent.map((s) => `${s.ticker} (${s.model})`).join(", ")}`
            );
          } else if (tgRes.skippedReason) {
            console.log(`[CRON] Telegram radar sin envío: ${tgRes.skippedReason}`);
          }
        } catch (err) {
          console.error("[CRON] Error en pipeline Radar+Telegram:", err);
        }
      },
      { timezone: "America/New_York" }
    );
  }

  globalForCron.isCronInitialized = true;
}

export function stopCronScheduler(): void {
  if (globalForCron.cronJob) globalForCron.cronJob.stop();
  if (globalForCron.radarPipelineJob) globalForCron.radarPipelineJob.stop();
  if (globalForCron.isCronInitialized) {
    globalForCron.isCronInitialized = false;
    console.log("[CRON] Scheduler detenido");
  }
}
