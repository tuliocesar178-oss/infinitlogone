import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  distanceToTargetKm,
  geofenceTransition,
  navTarget,
  MONITOR,
} from "@/lib/geofence";
import { haversineKm } from "@/lib/geo";
import { useDriverTracking } from '@/components/driver/tracking-context';
import { subscribeGps } from '@/lib/shared-gps';
import { validGpsTime } from '@/lib/tracking-sample';
import { STATUS_LABEL } from "@/lib/order-status";

export type LiveTelemetry = {
  lat: number;
  lng: number;
  speedKmh: number | null;
  heading: number | null;
  accuracy: number | null;
  distanceToTargetKm: number | null;
  updatedAt: string;
  gpsLost: boolean;
};

type TrackedOrder = {
  id: string;
  status: string;
  origin_lat: number | null;
  origin_lng: number | null;
  origin_address: string;
  destination_lat: number | null;
  destination_lng: number | null;
  destination_address: string;
};

const ACTIVE_STATUSES = [
  "driver_assigned",
  "en_route_pickup",
  "in_transit_to_pickup",
  "near_pickup",
  "arriving_pickup",
  "at_pickup",
  "loading",
  "loaded",
  "picked_up",
  "out_for_delivery",
  "in_transit",
  "near_destination",
  "arriving_destination",
  "at_destination",
  "unloading",
];

/**
 * Rastreamento automático em segundo plano + automação por geofencing.
 * Inicia sozinho quando existe um frete ativo e encerra ao entregar.
 */
export function useBackgroundTracking(
  order: TrackedOrder | null | undefined,
  userId: string | undefined,
): LiveTelemetry | null {
  const tracking = useDriverTracking();
  const submitRef = useRef(tracking?.submit); submitRef.current = tracking?.submit;
  const orderRef = useRef(order); orderRef.current = order;
  const [live, setLive] = useState<LiveTelemetry | null>(null);
  const statusRef = useRef<string | undefined>(order?.status);
  const transitioningRef = useRef(false);
  const idleSinceRef = useRef<number | null>(null);
  const idleAlertedRef = useRef(false);
  const speedAlertedRef = useRef(false);
  const lastFixRef = useRef<number>(Date.now());
  const lastValidFixRef = useRef<{ lat: number; lng: number; at: number; accuracy: number } | null>(null);
  const lastPersistedRef = useRef<{ lat: number; lng: number; at: number } | null>(null);
  const filteredSpeedRef = useRef<number | null>(null);
  const gpsLostAlertedRef = useRef(false);

  statusRef.current = order?.status;

  const orderId = order?.id;
  const active = !!orderId && !!userId && ACTIVE_STATUSES.includes(order?.status ?? "");

  useEffect(() => {
    if (!active || !order || !userId) return;
    const trackedOrder = order; const driverId = userId;
    idleSinceRef.current = null;
    idleAlertedRef.current = false;
    speedAlertedRef.current = false;
    lastValidFixRef.current = null;
    lastPersistedRef.current = null;
    filteredSpeedRef.current = null;
    gpsLostAlertedRef.current = false;

    async function logEvent(type: string, payload: Record<string, unknown>) {
      await supabase.from("order_events").insert({
        order_id: trackedOrder.id,
        event_type: type,
        actor_id: driverId,
        payload: payload as never,
      } as never);
    }

    async function applyGeofence(status: string, distanceKm: number | null) {
      const to = geofenceTransition(status, distanceKm);
      if (!to || to === status || transitioningRef.current) return;
      transitioningRef.current = true;
      try {
        const { error } = await supabase
          .from("orders")
          .update({ status: to as never, updated_at: new Date().toISOString() })
          .eq("id", trackedOrder.id);
        if (error) throw error;
        statusRef.current = to;
        await logEvent("geofence_transition", {
          from: status,
          to,
          distance_km: distanceKm,
        });
        toast.info(`Status atualizado automaticamente: ${STATUS_LABEL[to] ?? to}`);
      } catch (e) {
        console.error("[Geofence] falha ao atualizar status", e);
      } finally {
        transitioningRef.current = false;
      }
    }

    const stopWatching = subscribeGps(
      async (pos) => {
        const { latitude: lat, longitude: lng, speed, heading, accuracy, altitude } = pos.coords;
        const now = Number.isFinite(pos.timestamp) ? pos.timestamp : Date.now();
        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lng) ||
          Math.abs(lat) > 90 ||
          Math.abs(lng) > 180 ||
          !Number.isFinite(accuracy) ||
          accuracy <= 0 ||
          accuracy > 100
        ) {
          return;
        }

        const previousFix = lastValidFixRef.current;
        if (!validGpsTime(now, Date.now(), previousFix?.at)) return;
        let measuredSpeed =
          speed != null && Number.isFinite(speed) && speed >= 0 ? speed * 3.6 : null;
        if (measuredSpeed == null && previousFix) {
          const elapsedSeconds = (now - previousFix.at) / 1000;
          const movedKm = haversineKm(previousFix, { lat, lng });
          if (elapsedSeconds > 0 && elapsedSeconds <= 30 && movedKm * 1000 > Math.max(10, accuracy)) {
            measuredSpeed = (movedKm * 3600) / elapsedSeconds;
          }
        }
        const speedKmh =
          measuredSpeed == null
            ? null
            : Math.round(
                (filteredSpeedRef.current == null
                  ? measuredSpeed
                  : filteredSpeedRef.current * 0.65 + measuredSpeed * 0.35) * 10,
              ) / 10;
        if (speedKmh != null) filteredSpeedRef.current = speedKmh;

        const validHeading =
          heading != null && Number.isFinite(heading) && heading >= 0 && heading < 360
            ? heading
            : null;
        lastValidFixRef.current = { lat, lng, at: now, accuracy };
        lastFixRef.current = Date.now();
        gpsLostAlertedRef.current = false;

        const status = statusRef.current ?? order.status;
        const target = navTarget(status, orderRef.current ?? trackedOrder);
        const dist = distanceToTargetKm({ lat, lng }, target);
        const capturedAt = new Date(now).toISOString();

        setLive({
          lat,
          lng,
          speedKmh,
          heading: validHeading,
          accuracy,
          distanceToTargetKm: dist,
          updatedAt: capturedAt,
          gpsLost: false,
        });

        const lastPersisted = lastPersistedRef.current;
        const movedSincePersist = lastPersisted
          ? haversineKm(lastPersisted, { lat, lng })
          : Number.POSITIVE_INFINITY;
        const shouldPersist = !lastPersisted ||
          (Date.now() - lastPersisted.at >= 1000 && movedSincePersist * 1000 >= Math.max(2, accuracy * .25));
        if (shouldPersist && submitRef.current) {
          // Reserve this sample before async storage; concurrent callbacks cannot resend it.
          lastPersistedRef.current = { lat, lng, at: Date.now() };
          try {
            await submitRef.current({ sampleId: crypto.randomUUID(), orderId: trackedOrder.id,
              position: [lng, lat], capturedAt, sentAt: new Date().toISOString(),
              accuracy, heading: validHeading, speed: speedKmh,
              altitude: altitude != null && Number.isFinite(altitude) ? altitude : null,
              distanceKm: null, etaMinutes: null, status });
          } catch {
            lastPersistedRef.current = null;
            // The transport exposes errors; never report an unacknowledged fix as synced.
          }
        }

        // Automação por geofencing
        await applyGeofence(status, dist);

        // Monitoramento inteligente — parada prolongada
        if (speedKmh != null && speedKmh < MONITOR.idleSpeedKmh) {
          idleSinceRef.current = idleSinceRef.current ?? Date.now();
          const minutes = (Date.now() - idleSinceRef.current) / 60000;
          if (minutes >= MONITOR.idleAlertMinutes && !idleAlertedRef.current) {
            idleAlertedRef.current = true;
            await logEvent("idle_alert", { minutes: Math.round(minutes), lat, lng });
          }
        } else {
          idleSinceRef.current = null;
          idleAlertedRef.current = false;
        }

        // Monitoramento inteligente — excesso de velocidade
        if (speedKmh != null && speedKmh > MONITOR.speedLimitKmh) {
          if (!speedAlertedRef.current) {
            speedAlertedRef.current = true;
            await logEvent("speeding_alert", { speed_kmh: Math.round(speedKmh), lat, lng });
          }
        } else {
          speedAlertedRef.current = false;
        }
      },
      (err) => {
        console.error("[Tracking] Geolocation error:", err);
        setLive((previous) => (previous ? { ...previous, gpsLost: true } : previous));
      },
    );

    // O GPS avisa cada nova leitura; este relógio só atualiza o aviso de sinal perdido.
    const gpsCheck = window.setInterval(async () => {
      const secs = (Date.now() - lastFixRef.current) / 1000;
      if (secs > 30) {
        setLive((p) => (p ? { ...p, gpsLost: true } : p));
        if (!gpsLostAlertedRef.current) {
          gpsLostAlertedRef.current = true;
          await logEvent("gps_lost", { seconds_without_fix: Math.round(secs) });
        }
      }
    }, 1000);

    return () => {
      stopWatching();
      window.clearInterval(gpsCheck);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, orderId, userId]);

  return active ? live : null;
}
