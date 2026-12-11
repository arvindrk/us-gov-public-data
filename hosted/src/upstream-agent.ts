import { Agent, setGlobalDispatcher } from "undici";

/**
 * Keeps idle upstream connections open for 60s instead of Node's 4s default, so
 * calls seconds apart skip a new TLS handshake. Few upstreams advertise an idle
 * timeout (undici honors those that do); 60s stays under the shortest observed
 * (65s), so a reused socket isn't one the server just closed. Set globally here,
 * not in the SDK, which must honor whatever dispatcher its host installs.
 */
export function keepUpstreamConnectionsAlive(): void {
  setGlobalDispatcher(new Agent({ keepAliveTimeout: 60_000 }));
}
