// Preloaded before the server in the Docker image (node --import), so hosted-only setup runs first.
// Its dependencies belong in hosted/package.json: the published package never sees them.
// It imports the server's modules from ../dist, the same files dist/server.js loads, so both share one instance.
import "./telemetry.js";
import { keepUpstreamConnectionsAlive } from "./upstream-agent.js";

// Imported only once telemetry has started: it creates the server's logger, which telemetry must patch first.
// A static import would run while telemetry is still awaiting its own imports.
const { startResponseLog } = await import("./response-log.js");
keepUpstreamConnectionsAlive();
startResponseLog();
