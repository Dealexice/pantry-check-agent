/**
 * useFirestoreSync — Firestore ↔ Frontend Sync Hook
 *
 * Feature-flagged: only activates when VITE_ENABLE_FIRESTORE_SYNC=true
 * in the client .env file.
 *
 * Behaviour:
 *  1. On mount, loads inventory + shopping list + timeline from Firestore
 *     via the /api/inventory/* REST endpoints on the Express server.
 *  2. Exposes helpers that write-through to Firestore on every state mutation:
 *     - addItem, removeItem, finishItem, spoilItem
 *     - addShoppingItem, toggleShoppingItem, checkoutShoppingItems
 *     - undoTimelineItem
 *  3. Falls back gracefully to local state if the API is unreachable.
 *
 * Usage:
 *   const sync = useFirestoreSync();
 *   // Replace useState handlers with sync.addItem(newItem) etc.
 */

import { useState, useEffect, useCallback, useRef } from "react";

const API_BASE = import.meta.env.VITE_COPILOTKIT_URL || "http://localhost:4000";
const SYNC_ENABLED = import.meta.env.VITE_ENABLE_FIRESTORE_SYNC === "true";
const LOCATION_FILTER = import.meta.env.VITE_DEFAULT_LOCATION || "All";

// Debounce ms for bulk-sync after local mutations
const DEBOUNCE_MS = 2000;

// ── Helpers ──────────────────────────────────────────────────────────────────

async function apiFetch(path, options = {}) {
  const url = `${API_BASE}/api/inventory${path}`;
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...options.headers },
    ...options,
  });
  if (!res.ok) throw new Error(`[sync] ${options.method || "GET"} ${url} → ${res.status}`);
  return res.json();
}

/** Durable days-until-expiry calculation */
function daysUntil(dateStr) {
  if (!dateStr) return null;
  return Math.ceil((new Date(dateStr) - new Date()) / (1000 * 60 * 60 * 24));
}

function computeStatus(expirationDate) {
  const d = daysUntil(expirationDate);
  if (d === null) return "Fresh";
  if (d < 0) return "Spoiled";
  if (d <= 2) return "Expiring Soon";
  return "Fresh";
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useFirestoreSync() {
  const [inventory, setInventory] = useState([]);
  const [shoppingList, setShoppingList] = useState([]);
  const [timeline, setTimeline] = useState([]);
  const [loading, setLoading] = useState(SYNC_ENABLED);
  const [error, setError] = useState(null);
  const [syncEnabled] = useState(SYNC_ENABLED);

  // Debounce ref for bulk-sync
  const debounceTimer = useRef(null);

  // ── Load on mount ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!SYNC_ENABLED) return;
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [invRes, shopRes, tlRes] = await Promise.all([
        apiFetch(`?location=${LOCATION_FILTER}`),
        apiFetch("/shopping"),
        apiFetch("/timeline"),
      ]);

      setInventory(
        (invRes.items || []).map((item) => ({
          ...item,
          status: item.status || computeStatus(item.expirationDate),
          isNewIngested: false,
        }))
      );

      setShoppingList(
        (shopRes.items || []).map((item) => ({
          id: item.id,
          name: item.name || item.item_name,
          quantity: item.quantity || "1 unit",
          completed: item.completed || false,
        }))
      );

      setTimeline(
        (tlRes.items || []).map((item) => ({
          id: item.id,
          name: item.name || item.item_name,
          status: item.status || "Finished",
          location: item.location || "fridge",
          quantity: item.quantity || "1 unit",
          expirationDate: item.expirationDate || null,
          loggedAt: item.logged_at || null,
        }))
      );
    } catch (err) {
      console.warn("[useFirestoreSync] Load failed — using local state only:", err.message);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // ── Debounced bulk-sync (inventory + shopping + timeline → Firestore) ────
  const scheduleBulkSync = useCallback((inv, shop, tl) => {
    if (!SYNC_ENABLED) return;
    clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(async () => {
      try {
        await apiFetch("/sync", {
          method: "POST",
          body: JSON.stringify({ inventory: inv, shoppingList: shop, timeline: tl }),
        });
      } catch (err) {
        console.warn("[useFirestoreSync] Bulk sync failed:", err.message);
      }
    }, DEBOUNCE_MS);
  }, []);

  // ── Inventory mutations ────────────────────────────────────────────────────

  const addItem = useCallback((newItem) => {
    setInventory((prev) => {
      const next = [newItem, ...prev];
      scheduleBulkSync(next, shoppingList, timeline);
      if (SYNC_ENABLED) {
        apiFetch("/item", { method: "POST", body: JSON.stringify(newItem) })
          .catch((e) => console.warn("[sync] addItem write-through failed:", e.message));
      }
      return next;
    });
  }, [shoppingList, timeline, scheduleBulkSync]);

  const removeItem = useCallback((itemId) => {
    setInventory((prev) => {
      const item = prev.find((i) => i.id === itemId);
      const next = prev.filter((i) => i.id !== itemId);
      scheduleBulkSync(next, shoppingList, timeline);
      if (SYNC_ENABLED && item) {
        apiFetch(`/item/${itemId}?location=${item.location || "fridge"}`, { method: "DELETE" })
          .catch((e) => console.warn("[sync] removeItem failed:", e.message));
      }
      return next;
    });
  }, [shoppingList, timeline, scheduleBulkSync]);

  const finishItem = useCallback((item) => {
    const timelineEntry = { ...item, status: "Finished", loggedAt: new Date().toISOString() };
    const newShopItem = { id: "shop-" + Date.now(), name: item.name, quantity: item.quantity, completed: false };

    setInventory((prev) => prev.filter((i) => i.id !== item.id));
    setTimeline((prev) => [timelineEntry, ...prev]);
    setShoppingList((prev) => {
      const next = [...prev, newShopItem];
      scheduleBulkSync(inventory.filter((i) => i.id !== item.id), next, [timelineEntry, ...timeline]);
      return next;
    });

    if (SYNC_ENABLED) {
      Promise.all([
        apiFetch(`/item/${item.id}?location=${item.location || "fridge"}`, { method: "DELETE" }),
        apiFetch("/timeline", { method: "POST", body: JSON.stringify(timelineEntry) }),
        apiFetch("/shopping", { method: "POST", body: JSON.stringify(newShopItem) }),
      ]).catch((e) => console.warn("[sync] finishItem failed:", e.message));
    }
  }, [inventory, timeline, scheduleBulkSync]);

  const spoilItem = useCallback((itemId) => {
    setInventory((prev) => {
      const item = prev.find((i) => i.id === itemId);
      if (!item) return prev;
      const timelineEntry = { ...item, status: "Spoiled", loggedAt: new Date().toISOString() };
      setTimeline((t) => [timelineEntry, ...t]);
      const next = prev.filter((i) => i.id !== itemId);
      scheduleBulkSync(next, shoppingList, [timelineEntry, ...timeline]);

      if (SYNC_ENABLED) {
        Promise.all([
          apiFetch(`/item/${itemId}?location=${item.location || "fridge"}`, { method: "DELETE" }),
          apiFetch("/timeline", { method: "POST", body: JSON.stringify(timelineEntry) }),
        ]).catch((e) => console.warn("[sync] spoilItem failed:", e.message));
      }
      return next;
    });
  }, [shoppingList, timeline, scheduleBulkSync]);

  // ── Shopping list mutations ─────────────────────────────────────────────────

  const addShoppingItem = useCallback((name, quantity = "1 unit") => {
    const newItem = { id: "shop-" + Date.now(), name, quantity, completed: false };
    setShoppingList((prev) => {
      const next = [...prev, newItem];
      scheduleBulkSync(inventory, next, timeline);
      if (SYNC_ENABLED) {
        apiFetch("/shopping", { method: "POST", body: JSON.stringify(newItem) })
          .catch((e) => console.warn("[sync] addShoppingItem failed:", e.message));
      }
      return next;
    });
    return newItem;
  }, [inventory, timeline, scheduleBulkSync]);

  const toggleShoppingItem = useCallback((itemId, completed) => {
    setShoppingList((prev) => {
      const next = prev.map((i) => i.id === itemId ? { ...i, completed } : i);
      if (SYNC_ENABLED) {
        apiFetch(`/shopping/${itemId}`, {
          method: "PATCH",
          body: JSON.stringify({ completed }),
        }).catch((e) => console.warn("[sync] toggleShoppingItem failed:", e.message));
      }
      return next;
    });
  }, []);

  const checkoutShoppingItems = useCallback(() => {
    setShoppingList((prev) => {
      const checked = prev.filter((s) => s.completed);
      if (!checked.length) return prev;

      const newInventoryItems = checked.map((s) => ({
        id: "inv-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6),
        name: s.name,
        quantity: s.quantity || "1 unit",
        category: "Grocery",
        location: "fridge",
        expirationDate: new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0],
        status: "Fresh",
        isNewIngested: true,
      }));

      setInventory((inv) => {
        const next = [...newInventoryItems, ...inv];
        scheduleBulkSync(next, prev.filter((s) => !s.completed), timeline);
        return next;
      });

      if (SYNC_ENABLED) {
        newInventoryItems.forEach((item) =>
          apiFetch("/item", { method: "POST", body: JSON.stringify(item) })
            .catch((e) => console.warn("[sync] checkout write-through failed:", e.message))
        );
      }

      return prev.filter((s) => !s.completed);
    });
  }, [timeline, scheduleBulkSync]);

  // ── Timeline mutations ─────────────────────────────────────────────────────

  const undoTimelineItem = useCallback((timelineItemId) => {
    setTimeline((prev) => {
      const item = prev.find((i) => i.id === timelineItemId);
      if (!item) return prev;
      const restored = { ...item, status: "Fresh", isNewIngested: true, loggedAt: undefined };
      setInventory((inv) => [restored, ...inv]);
      const next = prev.filter((i) => i.id !== timelineItemId);
      scheduleBulkSync([restored, ...inventory], shoppingList, next);

      if (SYNC_ENABLED) {
        apiFetch(`/timeline/${timelineItemId}`, { method: "DELETE" })
          .catch((e) => console.warn("[sync] undoTimelineItem failed:", e.message));
      }
      return next;
    });
  }, [inventory, shoppingList, scheduleBulkSync]);

  // ── Refresh (manual re-load from Firestore) ────────────────────────────────
  const refresh = useCallback(() => {
    if (SYNC_ENABLED) loadAll();
  }, []);

  return {
    // State
    inventory,
    shoppingList,
    timeline,
    loading,
    error,
    syncEnabled,

    // Setters (for agent tool handlers that set state directly)
    setInventory,
    setShoppingList,
    setTimeline,

    // Write-through actions
    addItem,
    removeItem,
    finishItem,
    spoilItem,
    addShoppingItem,
    toggleShoppingItem,
    checkoutShoppingItems,
    undoTimelineItem,

    // Utilities
    refresh,
  };
}

export default useFirestoreSync;
