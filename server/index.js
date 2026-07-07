/**
 * CopilotKit Runtime Server
 *
 * Express server on port 4000 that proxies AG-UI events from the
 * Python FastAPI backend (port 8000) to the React frontend.
 */

import express from "express";
import { CopilotRuntime } from "@copilotkit/runtime/v2";
import { createCopilotExpressHandler } from "@copilotkit/runtime/v2/express";
import { HttpAgent } from "@ag-ui/client";
import dotenv from "dotenv";
import inventorySyncRouter from "./inventory-sync.routes.js";

dotenv.config({ path: "../.env" });

const app = express();
const PORT = process.env.COPILOTKIT_PORT || 4000;

// Point to the Python AG-UI server (mounted at /agui to avoid /api/* conflicts)
const AG_UI_URL = process.env.AG_UI_URL || "http://localhost:8000/agui";

// Create the CopilotKit Runtime with the remote AG-UI agent
const runtime = new CopilotRuntime({
  agents: {
    pantry_chef: new HttpAgent({ url: AG_UI_URL }),
  },
});

// CORS middleware
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "*");
  res.header("Access-Control-Allow-Methods", "*");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

// Create the Express handler with basePath and single-route mode
const handleRequest = createCopilotExpressHandler({
  runtime,
  basePath: "/api/copilotkit",
  mode: "single-route",
});

// Mount at root app.use(handleRequest) because handleRequest router filters by basePath internally
app.use(handleRequest);

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "copilotkit-runtime" });
});

// ── Firestore Sync REST API (feature-flagged via ENABLE_FIRESTORE_SYNC=true) ──
app.use("/api/inventory", inventorySyncRouter);

app.listen(PORT, () => {
  console.log(`✅ CopilotKit Runtime running at http://localhost:${PORT}`);
  console.log(`   → Proxying to AG-UI server at ${AG_UI_URL}`);
  console.log(`   → Frontend endpoint: http://localhost:${PORT}/api/copilotkit`);
  const syncEnabled = process.env.ENABLE_FIRESTORE_SYNC === "true";
  console.log(`   → Firestore sync: ${syncEnabled ? "✅ ENABLED at /api/inventory" : "⚠️  DISABLED (set ENABLE_FIRESTORE_SYNC=true)"}`);
});
