import { createHostServiceKey } from "./index.js";

export interface HostPerformanceClock {
  readonly timeOrigin: number;
  now(): number;
}

export const hostPerformanceClockService =
  createHostServiceKey<HostPerformanceClock>("performance-clock");
