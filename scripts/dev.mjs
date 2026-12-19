// Serve the real Express routes while Vite rebuilds the view scripts on edit.
import { build } from "vite";
await build({ build: { watch: {} } });
await import("../server.js");
