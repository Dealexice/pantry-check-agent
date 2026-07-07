/**
 * Firestore Sync REST Routes
 *
 * Adds /api/inventory routes to the Express CopilotKit server.
 * These proxy Firestore reads/writes so the React frontend can persist
 * inventory, shopping list, and timeline state across sessions.
 *
 * Feature Flag: ENABLE_FIRESTORE_SYNC=true in .env
 *
 * Endpoints:
 *  GET  /api/inventory            → list all inventory items (all locations)
 *  GET  /api/inventory/shopping   → list shopping list items
 *  GET  /api/inventory/timeline   → list timeline history
 *  POST /api/inventory/sync       → full push: frontend → Firestore (bulk upsert)
 *  POST /api/inventory/item       → upsert a single inventory item
 *  DELETE /api/inventory/item/:id → delete item by id from all locations
 *  POST /api/inventory/shopping   → add shopping list item
 *  PATCH /api/inventory/shopping/:id → toggle purchased flag
 *  POST /api/inventory/timeline   → log a finished/spoiled item
 *  DELETE /api/inventory/timeline/:id → undo (restore) a timeline item
 */

import express from "express";
import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { createRequire } from "module";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const router = express.Router();

// ── Firebase Admin Init ──────────────────────────────────────────────────────

const CREDENTIALS_PATH = process.env.FIREBASE_CREDENTIALS ||
  path.resolve(__dirname, "../kaggle-pantrycheck-500513-f511960845a2.json");

let db = null;

function initDb() {
  if (db) return db;
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    console.warn("[sync] Firebase credentials not found — sync endpoints disabled");
    return null;
  }
  if (!getApps().length) {
    initializeApp({ credential: cert(CREDENTIALS_PATH) });
  }
  db = getFirestore();
  return db;
}

// ── Location Helpers ──────────────────────────────────────────────────────────

const ALL_LOCATIONS = ["fridge", "freezer", "pantry", "cabinet"];

function collectionFor(location = "fridge") {
  const clean = String(location).toLowerCase().trim();
  return clean.endsWith("_inventory") ? clean : `${clean}_inventory`;
}

/** Serialise Firestore Timestamps → ISO strings for JSON transport */
function serialize(data) {
  if (!data || typeof data !== "object") return data;
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === "object" && typeof v.toDate === "function") {
      out[k] = v.toDate().toISOString();
    } else if (Array.isArray(v)) {
      out[k] = v.map(serialize);
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      out[k] = serialize(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

// ── Feature Flag Guard ────────────────────────────────────────────────────────

router.use((req, res, next) => {
  if (process.env.ENABLE_FIRESTORE_SYNC !== "true") {
    return res.status(503).json({
      error: "Firestore sync is disabled",
      hint: "Set ENABLE_FIRESTORE_SYNC=true in .env to enable",
    });
  }
  const db = initDb();
  if (!db) {
    return res.status(503).json({ error: "Firebase not initialised — check FIREBASE_CREDENTIALS" });
  }
  req.db = db;
  next();
});

/** Calculate dynamic status (Expired, Expiring Soon, Fresh) based on expiration date */
function computeStatus(expDateStr, fallbackStatus = "Fresh") {
  if (!expDateStr) return fallbackStatus;
  const dStr = String(expDateStr).split("T")[0];
  const exp = new Date(dStr);
  if (isNaN(exp.getTime())) return fallbackStatus;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((exp - today) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return "Expired";
  if (diffDays <= 2) return "Expiring Soon";
  return "Fresh";
}

// ── GET /api/inventory — list all inventory items ────────────────────────────

router.get("/", async (req, res) => {
  try {
    const { location } = req.query;
    const locations = location && location !== "All"
      ? [String(location).toLowerCase()]
      : ALL_LOCATIONS;

    const items = [];
    for (const loc of locations) {
      const col = collectionFor(loc);
      const snap = await req.db.collection(col).get();
      snap.forEach((doc) => {
        const data = serialize(doc.data() || {});
        const expDate = data.expiration_date || data.expirationDate || null;
        items.push({
          id: doc.id,
          ...data,
          // Normalise field names to frontend convention
          name: data.name || data.item_name || doc.id,
          quantity: data.current_quantity || data.quantity || "1 unit",
          category: data.category || "Grocery",
          location: data.location || loc,
          expirationDate: expDate,
          status: computeStatus(expDate, data.status || "Fresh"),
        });
      });
    }
    res.json({ items, count: items.length });
  } catch (err) {
    console.error("[sync GET /inventory]", err);
    res.status(500).json({ error: err.message });
  }
});

// ── GET /api/inventory/shopping ──────────────────────────────────────────────

router.get("/shopping", async (req, res) => {
  try {
    const snap = await req.db.collection("shopping_list").orderBy("created_at", "desc").get();
    const items = snap.docs.map((doc) => ({
      id: doc.id,
      ...serialize(doc.data()),
    }));
    res.json({ items });
  } catch (err) {
    console.error("[sync GET /shopping]", err);
    res.status(500).json({ error: err.message });
  }
});

// ── GET /api/inventory/timeline ──────────────────────────────────────────────

router.get("/timeline", async (req, res) => {
  try {
    const snap = await req.db.collection("timeline")
      .orderBy("logged_at", "desc")
      .limit(100)
      .get();
    const items = snap.docs.map((doc) => ({
      id: doc.id,
      ...serialize(doc.data()),
    }));
    res.json({ items });
  } catch (err) {
    console.error("[sync GET /timeline]", err);
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/inventory/sync — bulk push frontend state → Firestore ──────────

router.post("/sync", express.json(), async (req, res) => {
  try {
    const { inventory = [], shoppingList = [], timeline = [] } = req.body;
    const batch = req.db.batch();
    let opCount = 0;

    // Upsert inventory items
    for (const item of inventory) {
      if (!item?.id) continue;
      const col = collectionFor(item.location || "fridge");
      const ref = req.db.collection(col).doc(item.id);
      const expDate = item.expirationDate || item.expiration_date || null;
      batch.set(ref, {
        name: item.name,
        item_name: item.name,
        current_quantity: item.quantity,
        quantity: item.quantity,
        category: item.category || "Grocery",
        location: item.location || "fridge",
        expiration_date: expDate,
        expirationDate: expDate,
        status: computeStatus(expDate, item.status || "Fresh"),
        updated_at: FieldValue.serverTimestamp(),
      }, { merge: true });
      opCount++;
    }

    // Upsert shopping list items
    for (const item of shoppingList) {
      if (!item?.id) continue;
      const ref = req.db.collection("shopping_list").doc(item.id);
      batch.set(ref, {
        item_name: item.name,
        name: item.name,
        quantity: item.quantity || "1 unit",
        completed: item.completed || false,
        updated_at: FieldValue.serverTimestamp(),
      }, { merge: true });
      opCount++;
    }

    // Upsert timeline items
    for (const item of timeline) {
      if (!item?.id) continue;
      const ref = req.db.collection("timeline").doc(item.id);
      batch.set(ref, {
        item_name: item.name || item.item_name,
        name: item.name || item.item_name,
        location: item.location || "fridge",
        quantity: item.quantity || "1 unit",
        status: item.status || "Finished",
        expirationDate: item.expirationDate || null,
        logged_at: item.loggedAt || new Date().toISOString(),
      }, { merge: true });
      opCount++;
    }

    await batch.commit();
    res.json({ success: true, operations: opCount });
  } catch (err) {
    console.error("[sync POST /sync]", err);
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/inventory/item — upsert a single inventory item ────────────────

router.post("/item", express.json(), async (req, res) => {
  try {
    const item = req.body;
    if (!item?.id || !item?.name) {
      return res.status(400).json({ error: "item.id and item.name are required" });
    }
    const col = collectionFor(item.location || "fridge");
    const expDate = item.expirationDate || item.expiration_date || null;
    await req.db.collection(col).doc(item.id).set({
      name: item.name,
      item_name: item.name,
      current_quantity: item.quantity,
      quantity: item.quantity,
      category: item.category || "Grocery",
      location: item.location || "fridge",
      expiration_date: expDate,
      expirationDate: expDate,
      status: computeStatus(expDate, item.status || "Fresh"),
      updated_at: FieldValue.serverTimestamp(),
    }, { merge: true });
    res.json({ success: true, id: item.id });
  } catch (err) {
    console.error("[sync POST /item]", err);
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE /api/inventory/item/:id ───────────────────────────────────────────

router.delete("/item/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { location } = req.query;
    const locations = location && location !== "All"
      ? [String(location).toLowerCase()]
      : ALL_LOCATIONS;

    let deleted = 0;
    for (const loc of locations) {
      const ref = req.db.collection(collectionFor(loc)).doc(id);
      const doc = await ref.get();
      if (doc.exists) {
        await ref.delete();
        deleted++;
      }
    }
    res.json({ success: true, deleted });
  } catch (err) {
    console.error("[sync DELETE /item]", err);
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/inventory/shopping ─────────────────────────────────────────────

router.post("/shopping", express.json(), async (req, res) => {
  try {
    const { id, name, quantity = "1 unit" } = req.body;
    if (!name) return res.status(400).json({ error: "name is required" });
    const docId = id || `shop-${Date.now()}`;
    await req.db.collection("shopping_list").doc(docId).set({
      item_name: name,
      name,
      quantity,
      completed: false,
      created_at: FieldValue.serverTimestamp(),
    }, { merge: true });
    res.json({ success: true, id: docId });
  } catch (err) {
    console.error("[sync POST /shopping]", err);
    res.status(500).json({ error: err.message });
  }
});

// ── PATCH /api/inventory/shopping/:id — toggle purchased ─────────────────────

router.patch("/shopping/:id", express.json(), async (req, res) => {
  try {
    const { id } = req.params;
    const { completed } = req.body;
    await req.db.collection("shopping_list").doc(id).update({
      completed: Boolean(completed),
      updated_at: FieldValue.serverTimestamp(),
    });
    res.json({ success: true });
  } catch (err) {
    console.error("[sync PATCH /shopping]", err);
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/inventory/timeline — log item ───────────────────────────────────

router.post("/timeline", express.json(), async (req, res) => {
  try {
    const { id, name, location, quantity, status, expirationDate } = req.body;
    if (!id || !name) return res.status(400).json({ error: "id and name are required" });
    await req.db.collection("timeline").doc(id).set({
      item_name: name,
      name,
      location: location || "fridge",
      quantity: quantity || "1 unit",
      status: status || "Finished",
      expirationDate: expirationDate || null,
      logged_at: new Date().toISOString(),
    }, { merge: true });
    res.json({ success: true });
  } catch (err) {
    console.error("[sync POST /timeline]", err);
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE /api/inventory/timeline/:id — undo ─────────────────────────────────

router.delete("/timeline/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const ref = req.db.collection("timeline").doc(id);
    const doc = await ref.get();
    if (!doc.exists) return res.status(404).json({ error: "Timeline item not found" });

    const data = serialize(doc.data());
    // Restore to inventory
    const col = collectionFor(data.location || "fridge");
    await req.db.collection(col).doc(id).set({
      name: data.name || data.item_name || id,
      item_name: data.name || data.item_name || id,
      current_quantity: data.quantity || "1 unit",
      quantity: data.quantity || "1 unit",
      location: data.location || "fridge",
      expiration_date: data.expirationDate || null,
      expirationDate: data.expirationDate || null,
      status: "Fresh",
      updated_at: FieldValue.serverTimestamp(),
    }, { merge: true });

    await ref.delete();
    res.json({ success: true, restored: data });
  } catch (err) {
    console.error("[sync DELETE /timeline]", err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
