import { createContext, useContext } from 'react';
import type { LiveTelemetry } from '@/hooks/use-background-tracking';
import type { TrackingSample } from '@/lib/tracking-sample';
export interface DriverTrackingState {
  live: Record<string, LiveTelemetry | null>;
  saved: Record<string, string>;
  error: string | null;
  submit: (sample: TrackingSample) => Promise<void>;
  metrics: (orderId: string, etaMinutes: number | null, distanceKm: number | null) => void;
}
export const DriverTrackingContext = createContext<DriverTrackingState | null>(null);
export function useDriverTracking() { return useContext(DriverTrackingContext); }