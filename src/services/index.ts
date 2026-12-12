/**
 * Single adapter instance for the app. Swap MockServiceAdapter for a future
 * authenticated HTTP adapter here; pages never import fixtures directly.
 */
import type { ServiceAdapter } from './contracts/ServiceAdapter';
import { MockServiceAdapter } from './mock/MockServiceAdapter';

export const mockAdapter = new MockServiceAdapter({ latencyMs: import.meta.env.MODE === 'test' ? 0 : 350 });

export const services: ServiceAdapter = mockAdapter;

export type { ServiceAdapter } from './contracts/ServiceAdapter';
