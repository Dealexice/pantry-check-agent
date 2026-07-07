import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useCopilotAction, useCopilotReadable, useCoAgent, useCopilotChat } from "@copilotkit/react-core";
import { CopilotChat } from "@copilotkit/react-core/v2";
import NutritionCard from "./NutritionCard";
import AddEntryDialog from "./AddEntryDialog";
import AddItemModal from "./ScanModal";
import ScanReceiptModal from "./ScanReceiptModal";
import ConfirmModal from "./ConfirmModal";
import useFirestoreSync from "../hooks/useFirestoreSync";

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Returns days remaining (negative = expired) */
const daysUntilExpiry = (expirationDate) => {
  if (!expirationDate) return null;
  return Math.ceil((new Date(expirationDate) - new Date()) / (1000 * 60 * 60 * 24));
};

/** PantryCheck 5-bucket classification (matches reference HTML) */
const classifyExpiry = (item) => {
  const days = daysUntilExpiry(item.expirationDate);
  if (days === null) return "checkExpiration"; // No date → Check Expiration
  if (days < 0) return "expired";              // Past date → Expired
  if (days <= 2) return "checkSpoiled";        // ≤2 days  → Check if Spoiled
  if (days <= 14) return "nearingExpiration";  // ≤14 days → Nearing Expiration
  return "stale";                              // Older    → Stale
};

const NON_FOOD_KEYWORDS = [
  "cleaner", "clean", "softener", "soap", "detergent", "bleach", "fabric",
  "baking cases", "paper", "foil", "tissue", "wipes", "shampoo", "sponge",
  "trash", "bag", "sanitizer", "disinfectant", "toilet", "towel", "wrap", "foil"
];

const NON_FOOD_CATEGORIES = [
  "Cleaning", "Household", "Supplies", "Hygiene", "Chemicals", "Non-Food", "Toiletries"
];

/** Edible food safety filter — strictly excludes household cleaning chemicals, paper goods, & non-food items */
const isEdibleFoodItem = (item) => {
  if (!item) return false;
  const name = (typeof item === "string" ? item : item.name || "").toLowerCase();
  const category = (typeof item === "object" && item.category ? item.category : "").toLowerCase();

  // Check category
  if (NON_FOOD_CATEGORIES.some((cat) => category.includes(cat.toLowerCase()))) {
    return false;
  }

  // Check item name against non-edible keywords
  if (NON_FOOD_KEYWORDS.some((kw) => name.includes(kw))) {
    return false;
  }

  return true;
};

const EXPIRY_BUCKET_META = {
  checkExpiration: { label: "Check Expiration",    color: "#8E8E93", bg: "rgba(142,142,147,0.1)",  icon: "❓", desc: "No expiration data — worth double-checking" },
  expired:         { label: "Expired",              color: "#FF3B30", bg: "rgba(255,59,48,0.08)",   icon: "🔴", desc: "Past expiration date — usually shelf-stable items" },
  checkSpoiled:    { label: "Check if Spoiled",     color: "#FF6B00", bg: "rgba(255,107,0,0.08)",   icon: "🟠", desc: "Closing in on expiration — may be going bad" },
  nearingExpiration:{ label: "Nearing Expiration",  color: "#FF9500", bg: "rgba(255,149,0,0.08)",   icon: "🟡", desc: "Plan to use in the coming days" },
  stale:           { label: "Stale",                color: "#c09000", bg: "rgba(255,204,0,0.1)",    icon: "🟤", desc: "Getting old, may have passed best-before" },
};

const CATEGORY_COLORS = {
  Dairy: "#5AC8FA", Produce: "#34C759", Meat: "#FF6B6B",
  Bakery: "#FF9500", Beverages: "#007AFF", "Pantry Staples": "#AF52DE",
  Grocery: "#64D2FF", Default: "#8E8E93",
};

const LOCATION_ICONS = { fridge: "🧊", freezer: "❄️", pantry: "🥫", cabinet: "🗄️", All: "📦" };

const STATUS_META = {
  Fresh:          { bg: "rgba(52,199,89,0.12)",   color: "#34C759" },
  "Expiring Soon":{ bg: "rgba(255,149,0,0.12)",   color: "#FF9500" },
  Spoiled:        { bg: "rgba(255,59,48,0.12)",    color: "#FF3B30" },
  Finished:       { bg: "rgba(142,142,147,0.12)",  color: "#8E8E93" },
};

/** Collapse/expand category group header */
function CategoryGroupHeader({ name, count, newBadge, expiryBadge, isOpen, onToggle }) {
  const catColor = CATEGORY_COLORS[name] || CATEGORY_COLORS.Default;
  return (
    <div className="category-header" onClick={onToggle} aria-expanded={isOpen}>
      <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
        <span className="category-dot" style={{ background: catColor }} />
        <span style={{ fontSize: "0.9rem", fontWeight: 700, color: "#1C1C1E" }}>{name}</span>
        <span style={{ fontSize: "0.8rem", color: "#8E8E93" }}>({count})</span>
        {newBadge > 0 && <span className="badge badge-new">+{newBadge} new</span>}
        {expiryBadge > 0 && (
          <span className="badge badge-expired">⚠️ {expiryBadge}</span>
        )}
      </div>
      <span className={`category-chevron ${isOpen ? "open" : ""}`}>›</span>
    </div>
  );
}

/** Expiry progress bar (0..100 %) — green→orange→red */
function ExpiryBar({ days, totalShelfDays = 30 }) {
  if (days === null) return null;
  const pct = Math.max(0, Math.min(100, (days / totalShelfDays) * 100));
  const color = days < 0 ? "#FF3B30" : days <= 2 ? "#FF6B00" : days <= 14 ? "#FF9500" : "#34C759";
  return (
    <div className="expiry-bar">
      <div className="expiry-bar-fill" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

/** Single inventory item card */
function InventoryCard({ item, onFinish, onSpoil, onDelete }) {
  const days = daysUntilExpiry(item.expirationDate);
  const statusMeta = STATUS_META[item.status] || STATUS_META.Fresh;
  const isNew = item.isNewIngested;
  const isExpiring = item.status === "Expiring Soon" || item.status === "Spoiled" || (days !== null && days <= 2);
  const cardClass = `inventory-card ${isNew ? "item-highlight-new" : isExpiring ? "expiring-soon-orange" : ""}`;
  const catColor = CATEGORY_COLORS[item.category] || CATEGORY_COLORS.Default;

  return (
    <div
      className={cardClass}
      style={{
        backgroundColor: "#FFFFFF",
        border: "1px solid #E5E5EA",
        borderRadius: "14px",
        padding: "0.9rem 1rem",
        boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: "0.5rem",
      }}
    >
      {/* Card Top: name + status badge */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 style={{ fontSize: "0.95rem", fontWeight: 700, color: "#1C1C1E", margin: 0, lineHeight: 1.3 }}>
            {item.name}
          </h3>
          <div style={{ display: "flex", gap: "0.35rem", marginTop: "0.25rem", flexWrap: "wrap", alignItems: "center" }}>
            {/* Category dot + name */}
            <span style={{ display: "flex", alignItems: "center", gap: "3px", fontSize: "0.7rem", color: "#8E8E93" }}>
              <span className="category-dot" style={{ background: catColor, width: "6px", height: "6px" }} />
              {item.category || "Uncategorized"}
            </span>
            {/* Location badge */}
            <span className="location-badge">
              {LOCATION_ICONS[item.location] || "📦"} {item.location || "fridge"}
            </span>
          </div>
        </div>
        <span
          className="badge"
          style={{ background: statusMeta.bg, color: statusMeta.color, marginLeft: "0.5rem", flexShrink: 0 }}
        >
          {item.status || "Fresh"}
        </span>
      </div>

      {/* Quantity */}
      <div style={{ fontSize: "0.8rem", color: "#8E8E93" }}>
        Qty: <strong style={{ color: "#1C1C1E" }}>{item.quantity}</strong>
      </div>

      {/* Expiry + progress bar */}
      {item.expirationDate && (
        <div>
          <div style={{ fontSize: "0.75rem", color: days !== null && days < 0 ? "#FF3B30" : days !== null && days <= 2 ? "#FF6B00" : "#8E8E93" }}>
            {days !== null && days < 0
              ? `Expired ${Math.abs(days)} day${Math.abs(days) !== 1 ? "s" : ""} ago`
              : days !== null && days === 0
              ? "Expires today"
              : days !== null && days <= 14
              ? `Expires in ${days} day${days !== 1 ? "s" : ""}`
              : `Best by: ${item.expirationDate}`}
          </div>
          <ExpiryBar days={days} />
        </div>
      )}

      {/* Action toolbar */}
      <div style={{ display: "flex", gap: "0.3rem", marginTop: "0.25rem" }}>
        <button
          onClick={onFinish}
          data-tooltip="Mark as finished & add to shopping list"
          style={{
            flex: 1, background: "var(--ios-system-green-light)", border: "1px solid #34C759",
            color: "#34C759", borderRadius: "var(--radius-xs)", padding: "0.3rem 0.4rem",
            fontSize: "0.72rem", fontWeight: 700, cursor: "pointer",
          }}
        >
          ✓ Finish
        </button>
        <button
          onClick={onSpoil}
          data-tooltip="Mark as spoiled & log to timeline"
          style={{
            background: "var(--ios-system-orange-light)", border: "1px solid #FF9500",
            color: "#FF9500", borderRadius: "var(--radius-xs)", padding: "0.3rem 0.5rem",
            fontSize: "0.72rem", fontWeight: 700, cursor: "pointer",
          }}
        >
          Spoil
        </button>
        <button
          onClick={onDelete}
          data-tooltip="Delete item"
          style={{
            background: "var(--ios-system-red-light)", border: "1px solid #FF3B30",
            color: "#FF3B30", borderRadius: "var(--radius-xs)", padding: "0.3rem 0.45rem",
            fontSize: "0.8rem", cursor: "pointer",
          }}
        >
          🗑️
        </button>
      </div>
    </div>
  );
}

/** Collapsible expiry alert section (matches PantryCheck 5 categories) */
function ExpirySectionCard({ bucketKey, items, onSpoil, onFinish }) {
  const [open, setOpen] = useState(true);
  const meta = EXPIRY_BUCKET_META[bucketKey];
  if (items.length === 0) return null;

  return (
    <div style={{
      background: "#FFFFFF", borderRadius: "14px", border: `1px solid ${meta.color}33`,
      boxShadow: "0 1px 3px rgba(0,0,0,0.03)", overflow: "hidden", marginBottom: "0.75rem",
    }}>
      <div
        onClick={() => setOpen((p) => !p)}
        style={{
          display: "flex", justifyContent: "space-between", alignItems: "center",
          padding: "1rem 1.25rem", cursor: "pointer", background: meta.bg,
          borderBottom: open ? `1px solid ${meta.color}22` : "none",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <span>{meta.icon}</span>
          <span style={{ fontSize: "0.95rem", fontWeight: 700, color: meta.color }}>{meta.label}</span>
          <span className="badge" style={{ background: meta.color, color: "#fff" }}>{items.length}</span>
        </div>
        <span style={{ color: meta.color, transition: "transform 0.2s", transform: open ? "rotate(90deg)" : "none" }}>›</span>
      </div>

      {open && (
        <div style={{ padding: "0.75rem 1rem", display: "flex", flexDirection: "column", gap: "0.4rem" }}>
          <p style={{ fontSize: "0.75rem", color: "#8E8E93", marginBottom: "0.5rem" }}>{meta.desc}</p>
          {items.map((item) => {
            const days = daysUntilExpiry(item.expirationDate);
            return (
              <div
                key={item.id}
                style={{
                  display: "flex", justifyContent: "space-between", alignItems: "center",
                  padding: "0.55rem 0.75rem", background: "#F2F2F7", borderRadius: "8px",
                  border: "1px solid #E5E5EA",
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: "0.875rem", color: "#1C1C1E" }}>{item.name}</div>
                  <div style={{ fontSize: "0.72rem", color: "#8E8E93" }}>
                    {item.quantity} · {item.location || "fridge"}
                    {item.expirationDate && ` · ${item.expirationDate}`}
                  </div>
                </div>
                <div style={{ display: "flex", gap: "0.3rem", alignItems: "center" }}>
                  {days !== null && (
                    <span style={{ fontSize: "0.72rem", fontWeight: 600, color: meta.color }}>
                      {days < 0 ? `${Math.abs(days)}d ago` : days === 0 ? "Today" : `${days}d`}
                    </span>
                  )}
                  <button
                    onClick={() => onSpoil(item.id)}
                    style={{ background: "var(--ios-system-orange-light)", border: "1px solid #FF9500", color: "#FF9500", borderRadius: "6px", padding: "0.2rem 0.45rem", fontSize: "0.7rem", fontWeight: 700, cursor: "pointer" }}
                  >
                    Spoil
                  </button>
                  <button
                    onClick={() => onFinish(item.id)}
                    style={{ background: "var(--ios-system-green-light)", border: "1px solid #34C759", color: "#34C759", borderRadius: "6px", padding: "0.2rem 0.45rem", fontSize: "0.7rem", fontWeight: 700, cursor: "pointer" }}
                  >
                    ✓
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ponytail: Quantity parser to detect quantity <= 0
const parseQuantityNumber = (qty) => {
  if (typeof qty === "number") return qty;
  if (!qty) return 1;
  const m = String(qty).match(/^(-?\d+(\.\d+)?)/);
  return m ? parseFloat(m[1]) : 1;
};

/**
 * ponytail: Expandable/Collapsible Recipe Accordion Card Component
 * Displays zero-waste recipe details with ingredients, steps, and macros.
 */
function RecipeAccordionCard({ recipe, onToggleExpand, onDelete }) {
  return (
    <div
      style={{
        background: "#FFFFFF",
        border: "1px solid #E5E5EA",
        borderRadius: "12px",
        overflow: "hidden",
        marginBottom: "0.85rem",
        boxShadow: "0 2px 6px rgba(0,0,0,0.04)",
      }}
    >
      {/* Header bar (always visible, click to toggle collapse/expand) */}
      <div
        onClick={onToggleExpand}
        style={{
          padding: "0.85rem 1rem",
          background: "#F9F9FB",
          cursor: "pointer",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderBottom: recipe.isExpanded ? "1px solid #E5E5EA" : "none",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flex: 1, minWidth: 0 }}>
          <span style={{ fontSize: "1.3rem" }}>{recipe.icon || "🍳"}</span>
          <div>
            <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "#1C1C1E" }}>{recipe.title}</div>
            <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.2rem", flexWrap: "wrap", alignItems: "center" }}>
              <span className="badge" style={{ background: "rgba(52,199,89,0.12)", color: "#34C759", fontSize: "0.7rem" }}>
                ⏱️ {recipe.prepTime || "15m"}
              </span>
              <span className="badge" style={{ background: "rgba(0,122,255,0.12)", color: "#007AFF", fontSize: "0.7rem" }}>
                💰 {recipe.cost || "<$10"}
              </span>
              {recipe.wasteSaved && (
                <span className="badge" style={{ background: "rgba(255,149,0,0.12)", color: "#FF9500", fontSize: "0.7rem" }}>
                  ♻️ {recipe.wasteSaved}
                </span>
              )}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            style={{ background: "none", border: "none", color: "#FF3B30", fontSize: "0.9rem", cursor: "pointer" }}
            title="Delete recipe"
          >
            🗑️
          </button>
          <span
            style={{
              fontSize: "1.1rem",
              color: "#8E8E93",
              transition: "transform 0.2s",
              transform: recipe.isExpanded ? "rotate(90deg)" : "rotate(0deg)",
            }}
          >
            ›
          </span>
        </div>
      </div>

      {/* Expandable Content Body */}
      {recipe.isExpanded && (
        <div style={{ padding: "1rem", display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          {/* Ingredients list */}
          <div>
            <h4 style={{ fontSize: "0.78rem", fontWeight: 700, color: "#8E8E93", textTransform: "uppercase", letterSpacing: "0.03em", margin: "0 0 0.4rem" }}>
              🛒 Ingredients Used
            </h4>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
              {(recipe.ingredients || []).map((ing, idx) => (
                <span
                  key={idx}
                  style={{
                    padding: "0.25rem 0.65rem",
                    borderRadius: "6px",
                    fontSize: "0.78rem",
                    fontWeight: 600,
                    background: ing.isExpiring ? "rgba(255,59,48,0.1)" : "#F2F2F7",
                    color: ing.isExpiring ? "#FF3B30" : "#1C1C1E",
                    border: ing.isExpiring ? "1px solid rgba(255,59,48,0.25)" : "1px solid #E5E5EA",
                  }}
                >
                  {ing.isExpiring ? "⚠️ " : "✓ "}{typeof ing === "string" ? ing : ing.name}
                </span>
              ))}
            </div>
          </div>

          {/* Instructions */}
          <div>
            <h4 style={{ fontSize: "0.78rem", fontWeight: 700, color: "#8E8E93", textTransform: "uppercase", letterSpacing: "0.03em", margin: "0 0 0.4rem" }}>
              📜 Preparation Steps
            </h4>
            <ol style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.85rem", color: "#1C1C1E", display: "flex", flexDirection: "column", gap: "0.35rem" }}>
              {(recipe.instructions || []).map((step, idx) => (
                <li key={idx} style={{ lineHeight: 1.4 }}>{step}</li>
              ))}
            </ol>
          </div>

          {/* Nutrition Macros breakdown */}
          {recipe.macros && (
            <div style={{ display: "flex", gap: "0.75rem", padding: "0.6rem 0.8rem", background: "#F2F2F7", borderRadius: "8px", alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ fontSize: "0.75rem", color: "#8E8E93", fontWeight: 600 }}>Nutrition:</span>
              <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "#1C1C1E" }}>🔥 {recipe.macros.calories} kcal</span>
              <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "#007AFF" }}>🥩 {recipe.macros.protein}</span>
              <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "#FF9500" }}>🍞 {recipe.macros.carbs}</span>
              <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "#AF52DE" }}>🥑 {recipe.macros.fat}</span>
              {recipe.macros.nutriScore && (
                <span className="badge" style={{ background: "#34C759", color: "#FFF", fontSize: "0.7rem", marginLeft: "auto" }}>
                  Nutri-Score {recipe.macros.nutriScore}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Main Workspace ────────────────────────────────────────────────────────────

/**
 * PantryWorkspace - Active Ambient Interface (iOS "Simple Blue & White" Theme)
 * Fully aligned with Pantry Check reference screens (HTML knowledge base).
 *
 * Screens: Inventory | Expiring | Shopping List | Timeline | Recipes
 */

// ---------------------------------------------------------------------------
// ChatImageUpload — Floating image-upload button overlaid in the chat sidebar.
// Uses useCopilotChat to programmatically send images to the agent.
// ---------------------------------------------------------------------------
function ChatImageUpload() {
  const { appendMessage } = useCopilotChat();
  const fileInputRef = useRef(null);
  const [pendingImages, setPendingImages] = useState([]);
  const [isSending, setIsSending] = useState(false);

  const handleFiles = useCallback((e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const readers = files.map(
      (file) =>
        new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = (evt) => resolve({ name: file.name, dataUrl: evt.target.result });
          reader.readAsDataURL(file);
        })
    );

    Promise.all(readers).then(async (images) => {
      setIsSending(true);
      try {
        // Build a message that embeds the image data URLs so the agent can see them
        const imageList = images
          .map((img) => `![${img.name}](${img.dataUrl})`)
          .join("\n");
        const text = `I've attached ${images.length} image${images.length > 1 ? "s" : ""} for you to analyse. Please identify the food items, receipts, or barcodes shown:\n\n${imageList}`;

        await appendMessage({ role: "user", content: text });
      } catch (err) {
        console.error("Failed to send image to agent:", err);
      } finally {
        setIsSending(false);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    });
  }, [appendMessage]);

  return (
    <div style={{
      position: "absolute",
      bottom: "10px",
      // Sit just left of the send button (CopilotKit send button is ~40px from right)
      right: "50px",
      zIndex: 200,
      pointerEvents: "auto",
    }}>
      <label
        title="Attach photo of food / receipt"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: "32px",
          height: "32px",
          borderRadius: "8px",
          background: isSending ? "#E5E5EA" : "#F2F2F7",
          border: "1px solid #D1D1D6",
          cursor: isSending ? "not-allowed" : "pointer",
          fontSize: "1rem",
          transition: "background 0.15s",
        }}
        onMouseEnter={(e) => { if (!isSending) e.currentTarget.style.background = "#E5E5EA"; }}
        onMouseLeave={(e) => { if (!isSending) e.currentTarget.style.background = "#F2F2F7"; }}
      >
        {isSending ? "⏳" : "🖼️"}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleFiles}
          disabled={isSending}
          style={{ display: "none" }}
        />
      </label>
    </div>
  );
}

export function PantryWorkspace() {
  // ── State ──────────────────────────────────────────────────────────────────
  // ── Firestore Sync (feature-flagged) ──────────────────────────────────────
  const sync = useFirestoreSync();
  const inventory = sync.inventory;
  const shoppingList = sync.shoppingList;
  const timeline = sync.timeline;
  const setInventory = sync.setInventory;
  const setShoppingList = sync.setShoppingList;
  const setTimeline = sync.setTimeline;


  const [activeTab, setActiveTab] = useState("Inventory");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedLocation, setSelectedLocation] = useState("All");
  const [selectedCategory, setSelectedCategory] = useState("All");

  // Category collapse state
  const [collapsedCategories, setCollapsedCategories] = useState({});

  // Modals
  const [isEntryDialogOpen, setIsEntryDialogOpen] = useState(false);
  const [isAddItemModalOpen, setIsAddItemModalOpen] = useState(false);
  const [isScanReceiptModalOpen, setIsScanReceiptModalOpen] = useState(false);
  const [addItemMode, setAddItemMode] = useState("scan");
  const [confirmState, setConfirmState] = useState({ isOpen: false, title: "", message: "", action: null });

  const [generatedRecipes, setGeneratedRecipes] = useState([]);

  const handleCommitReceiptItems = (items) => {
    if (!items || !items.length) return;
    items.forEach((i) => {
      const newItem = {
        id: i.id || ("inv-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6)),
        name: i.name,
        quantity: i.quantity || "1 unit",
        category: i.category || "Grocery",
        location: i.location || "pantry",
        expirationDate: i.expirationDate || new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0],
        status: "Fresh",
        isNewIngested: true,
      };
      if (sync && sync.addItem) {
        sync.addItem(newItem);
      } else {
        setInventory((prev) => [newItem, ...prev]);
      }
    });
  };

  // ponytail: Auto-remove items with quantity <= 0 from inventory & Firebase
  useEffect(() => {
    const zeroItems = inventory.filter((item) => parseQuantityNumber(item.quantity) <= 0);
    if (zeroItems.length > 0) {
      zeroItems.forEach((item) => {
        if (sync?.removeItem) {
          sync.removeItem(item.id);
        } else {
          setInventory((prev) => prev.filter((i) => i.id !== item.id));
        }
      });
    }
  }, [inventory]);

  // ponytail: Quick prompt dispatcher for Recipe Planner cards
  const handleQuickRecipePrompt = (promptText, type) => {
    // 1. Send text prompt to agent sidebar chat input if present
    const chatInput = document.querySelector(".copilotKitChat textarea, .copilotKitChat input");
    if (chatInput) {
      chatInput.value = promptText;
      chatInput.dispatchEvent(new Event("input", { bubbles: true }));
      const form = chatInput.closest("form");
      if (form) {
        form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
      }
    }

    // 2. Dynamically generate zero-waste recipe accordion card below recipe planner block (edible items only)
    const edibleInventory = inventory.filter(isEdibleFoodItem);
    const expiringItems = edibleInventory.filter((i) => {
      const d = daysUntilExpiry(i.expirationDate);
      return d !== null && d <= 2;
    });

    const expiringNames = expiringItems.length > 0
      ? expiringItems.map((i) => i.name)
      : edibleInventory.slice(0, 3).map((i) => i.name || "Food Item");

    let newRecipe = null;
    if (type === "expiring") {
      newRecipe = {
        id: "rec-" + Date.now(),
        title: "🥘 Expiring Inventory Rescue Bowl",
        icon: "⚠️",
        type: "Use Expiring Items",
        prepTime: "15 mins",
        cost: "$4.50",
        wasteSaved: `Saved ${expiringNames.length} expiring item(s)!`,
        isExpanded: true,
        ingredients: [
          ...expiringNames.map((n) => ({ name: n, isExpiring: true })),
          { name: "Olive oil & Garlic", isExpiring: false },
          { name: "Salt & Black pepper", isExpiring: false },
        ],
        instructions: [
          `Prep and chop your expiring food ingredients: ${expiringNames.join(", ")}.`,
          "Heat 1 tbsp olive oil in a skillet over medium-high heat with minced garlic.",
          "Sauté expiring food ingredients for 6-8 minutes until tender and fragrant.",
          "Season generously with salt, pepper, and fresh herbs. Serve immediately warm!",
        ],
        macros: { calories: 380, protein: "18g", carbs: "35g", fat: "12g", nutriScore: "A" },
      };
    } else if (type === "budget") {
      newRecipe = {
        id: "rec-" + Date.now(),
        title: "🍳 Budget Saver Skillet",
        icon: "💰",
        type: "Budget Meals",
        prepTime: "20 mins",
        cost: "$6.20 (Under $15)",
        wasteSaved: "High Value / Low Cost",
        isExpanded: true,
        ingredients: [
          { name: edibleInventory[0]?.name || "Eggs", isExpiring: false },
          { name: edibleInventory[1]?.name || "Avocado", isExpiring: false },
          { name: "Toast & Butter", isExpiring: false },
        ],
        instructions: [
          "Whisk eggs with a splash of milk and salt.",
          "Melt butter in non-stick pan, pour eggs and cook gently on low heat.",
          "Slice avocado and toast sourdough bread.",
          "Assemble budget skillet breakfast bowl and top with chili flakes.",
        ],
        macros: { calories: 450, protein: "24g", carbs: "30g", fat: "22g", nutriScore: "A" },
      };
    } else if (type === "zerowaste") {
      newRecipe = {
        id: "rec-" + Date.now(),
        title: "🥗 Zero-Waste Everything Casserole",
        icon: "🥗",
        type: "Zero Waste",
        prepTime: "25 mins",
        cost: "$8.00",
        wasteSaved: "100% Pantry Utilization",
        isExpanded: true,
        ingredients: edibleInventory.slice(0, 5).map((i, idx) => ({
          name: i.name,
          isExpiring: idx < 2,
        })),
        instructions: [
          "Preheat oven to 375°F (190°C).",
          "Combine all leftover produce and dairy in a greased baking dish.",
          "Bake for 20 minutes until golden brown and bubbly.",
          "Garnish with herbs and serve zero-waste meal family style.",
        ],
        macros: { calories: 510, protein: "28g", carbs: "52g", fat: "18g", nutriScore: "A" },
      };
    } else {
      newRecipe = {
        id: "rec-" + Date.now(),
        title: "📊 Pantry High-Protein Macro Audit",
        icon: "📊",
        type: "Nutrition Analysis",
        prepTime: "Instant",
        cost: "N/A",
        wasteSaved: "Nutritional Balance",
        isExpanded: true,
        ingredients: inventory.slice(0, 4).map((i) => ({ name: i.name || "Pantry Item", isExpiring: false })),
        instructions: [
          "Analyzed current inventory stock macro distribution across 4 main food groups.",
          "High protein density detected in Dairy & Meat items.",
          "Recommended meal pairing: Combine produce with healthy fats for optimal micronutrient absorption.",
        ],
        macros: { calories: 540, protein: "32g", carbs: "45g", fat: "16g", nutriScore: "A" },
      };
    }

    setGeneratedRecipes((prev) => [newRecipe, ...prev]);
  };

  // ── Derived Data ───────────────────────────────────────────────────────────

  const filteredInventory = useMemo(() => {
    return inventory.filter((item) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch = !q ||
        item.name.toLowerCase().includes(q) ||
        (item.category || "").toLowerCase().includes(q) ||
        (item.location || "").toLowerCase().includes(q);
      const matchesLocation = selectedLocation === "All" || (item.location || "fridge").toLowerCase() === selectedLocation.toLowerCase();
      const matchesCategory = selectedCategory === "All" || item.category === selectedCategory;
      return matchesSearch && matchesLocation && matchesCategory;
    });
  }, [inventory, searchQuery, selectedLocation, selectedCategory]);

  // Group by category for section-based display
  const groupedInventory = useMemo(() => {
    const groups = {};
    filteredInventory.forEach((item) => {
      const cat = item.category || "Uncategorized";
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(item);
    });
    return groups;
  }, [filteredInventory]);

  // Expiring buckets (5 categories matching PantryCheck reference)
  const expiringBuckets = useMemo(() => {
    const buckets = { checkExpiration: [], expired: [], checkSpoiled: [], nearingExpiration: [], stale: [] };
    inventory.forEach((item) => {
      buckets[classifyExpiry(item)].push(item);
    });
    return buckets;
  }, [inventory]);

  // Dynamic category list from inventory
  const availableCategories = useMemo(() => {
    const cats = new Set(inventory.map((i) => i.category).filter(Boolean));
    return ["All", ...Array.from(cats)];
  }, [inventory]);

  // Stats for header badges
  const urgentExpiryCount = expiringBuckets.expired.length + expiringBuckets.checkSpoiled.length;
  const pendingShoppingCount = shoppingList.filter((s) => !s.completed).length;

  // ── Security Confirmation Helper ────────────────────────────────────────────
  const requestDestructiveConfirmation = (title, message, onConfirmedExecute) => {
    setConfirmState({
      isOpen: true, title, message,
      action: () => {
        onConfirmedExecute();
        setConfirmState({ isOpen: false, title: "", message: "", action: null });
      },
    });
  };

  // ── Shared Action Handlers ──────────────────────────────────────────────────
  const handleFinishItem = (item) => {
    setInventory((prev) => prev.filter((i) => i.id !== item.id));
    setTimeline((prev) => [{ ...item, status: "Finished", loggedAt: new Date().toISOString() }, ...prev]);
    setShoppingList((prev) => [...prev, { id: "shop-" + Date.now(), name: item.name, quantity: item.quantity, completed: false }]);
  };

  const handleSpoilItem = (itemId) => {
    const target = inventory.find((i) => i.id === itemId);
    if (!target) return;
    setInventory((prev) => prev.filter((i) => i.id !== itemId));
    setTimeline((prev) => [{ ...target, status: "Spoiled", loggedAt: new Date().toISOString() }, ...prev]);
  };

  const handleDeleteItem = (item) => {
    requestDestructiveConfirmation(
      "Delete Item",
      `Are you sure you want to remove '${item.name}' from inventory?`,
      () => setInventory((prev) => prev.filter((i) => i.id !== item.id))
    );
  };

  const toggleCategory = (cat) => {
    setCollapsedCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  // ── CopilotKit Tool Registration ────────────────────────────────────────────

  useCopilotReadable({
    description: "User's real-time UI context: active view, location, search, item counts, expiry alerts.",
    value: {
      activeTab, selectedLocation, selectedCategory, searchQuery,
      inventoryCount: inventory.length,
      expiringCount: urgentExpiryCount,
      pendingShoppingCount,
      timelineCount: timeline.length,
      activeItemNames: inventory.map((i) => i.name),
    },
  });

  useCopilotAction({
    name: "deleteInventoryItem",
    description: "Delete an inventory item. SECURITY: triggers confirmation modal.",
    parameters: [
      { name: "itemId", type: "string", required: true },
      { name: "itemName", type: "string", required: true },
    ],
    handler: async ({ itemId, itemName }) => {
      requestDestructiveConfirmation("Delete Inventory Item",
        `Agent wants to remove '${itemName}' (ID: ${itemId}). Confirm?`,
        () => setInventory((prev) => prev.filter((i) => i.id !== itemId)));
      return `Prompted confirmation for deleting '${itemName}'.`;
    },
  });

  useCopilotAction({
    name: "bulkDeleteInventory",
    description: "Bulk delete items by status. SECURITY: triggers confirmation modal.",
    parameters: [{ name: "statusFilter", type: "string", required: true }],
    handler: async ({ statusFilter }) => {
      const toDelete = inventory.filter((i) => statusFilter === "All" || i.status === statusFilter);
      if (!toDelete.length) return `No items matching '${statusFilter}'.`;
      requestDestructiveConfirmation("Bulk Delete Items",
        `Delete ${toDelete.length} item(s) with status '${statusFilter}'?`,
        () => setInventory((prev) => prev.filter((i) => statusFilter !== "All" && i.status !== statusFilter)));
      return `Prompted bulk delete of ${toDelete.length} items.`;
    },
  });

  useCopilotAction({
    name: "updateExpirationDate",
    description: "Update expiration date and freshness badge for an inventory item.",
    parameters: [
      { name: "itemId", type: "string", required: true },
      { name: "newExpirationDate", type: "string", required: true },
    ],
    handler: async ({ itemId, newExpirationDate }) => {
      setInventory((prev) => prev.map((item) => {
        if (item.id !== itemId) return item;
        const d = daysUntilExpiry(newExpirationDate);
        const status = d < 0 ? "Spoiled" : d <= 2 ? "Expiring Soon" : "Fresh";
        return { ...item, expirationDate: newExpirationDate, status, isExpiringSoon: d <= 2 };
      }));
      return `Updated expiration for ${itemId} to ${newExpirationDate}.`;
    },
  });

  useCopilotAction({
    name: "markItemAsFinished",
    description: "Mark item finished: removes from inventory, logs timeline, optionally adds to shopping list.",
    parameters: [
      { name: "itemId", type: "string", required: true },
      { name: "addToShoppingList", type: "boolean", required: false },
    ],
    handler: async ({ itemId, addToShoppingList = true }) => {
      const target = inventory.find((i) => i.id === itemId);
      if (!target) return `Item ${itemId} not found.`;
      handleFinishItem(target);
      return `Marked '${target.name}' as finished.`;
    },
  });

  useCopilotAction({
    name: "markItemAsSpoiled",
    description: "Mark item spoiled — removes from inventory and logs to Timeline.",
    parameters: [{ name: "itemId", type: "string", required: true }],
    handler: async ({ itemId }) => {
      const target = inventory.find((i) => i.id === itemId);
      if (!target) return `Item ${itemId} not found.`;
      handleSpoilItem(itemId);
      return `Marked '${target.name}' as spoiled.`;
    },
  });

  useCopilotAction({
    name: "undoTimelineItem",
    description: "Restore an item from Timeline history back into active inventory.",
    parameters: [{ name: "itemId", type: "string", required: true }],
    handler: async ({ itemId }) => {
      const target = timeline.find((i) => i.id === itemId);
      if (!target) return `Timeline item ${itemId} not found.`;
      setTimeline((prev) => prev.filter((i) => i.id !== itemId));
      setInventory((prev) => [{ ...target, status: "Fresh", isNewIngested: true }, ...prev]);
      return `Restored '${target.name}' to inventory.`;
    },
  });

  useCopilotAction({
    name: "addShoppingListItem",
    description: "Add an item to the shopping list.",
    parameters: [
      { name: "name", type: "string", required: true },
      { name: "quantity", type: "string", required: false },
    ],
    handler: async ({ name, quantity = "1 unit" }) => {
      setShoppingList((prev) => [...prev, { id: "shop-" + Date.now(), name, quantity, completed: false }]);
      return `Added '${name}' to shopping list.`;
    },
  });

  useCopilotAction({
    name: "toggleShoppingListItem",
    description: "Toggle a shopping list item as checked/unchecked (in cart).",
    parameters: [
      { name: "itemId", type: "string", required: true },
      { name: "completed", type: "boolean", required: true },
    ],
    handler: async ({ itemId, completed }) => {
      setShoppingList((prev) => prev.map((item) => item.id === itemId ? { ...item, completed } : item));
      return `Toggled shopping item ${itemId} to ${completed}.`;
    },
  });

  useCopilotAction({
    name: "checkoutShoppingList",
    description: "Checkout: moves all checked-off shopping items into active inventory.",
    parameters: [],
    handler: async () => {
      const checked = shoppingList.filter((s) => s.completed);
      if (!checked.length) return "No checked-off items to check out.";
      const newItems = checked.map((s) => ({
        id: "inv-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6),
        name: s.name, quantity: s.quantity || "1 unit",
        category: "Grocery", location: "fridge",
        expirationDate: new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0],
        status: "Fresh", isNewIngested: true,
      }));
      setInventory((prev) => [...newItems, ...prev]);
      setShoppingList((prev) => prev.filter((s) => !s.completed));
      return `Checked out ${checked.length} item(s) into inventory.`;
    },
  });

  useCopilotAction({
    name: "openScanModal",
    description: "Open the scan/manual entry modal to add new items.",
    parameters: [{ name: "mode", type: "string", required: false }],
    handler: async ({ mode = "scan" }) => {
      setAddItemMode(mode);
      setIsAddItemModalOpen(true);
      return `Opened Add Item modal in '${mode}' mode.`;
    },
  });

  useCopilotAction({
    name: "renderNutritionCard",
    description: "Generative UI: render a NutritionCard in the agent chat bubble.",
    parameters: [
      { name: "itemName", type: "string", required: true },
      { name: "calories", type: "number", required: true },
      { name: "protein", type: "string", required: true },
      { name: "carbs", type: "string", required: true },
      { name: "fat", type: "string", required: true },
      { name: "healthScore", type: "number", required: false },
      { name: "tips", type: "array", items: { type: "string" }, required: false },
    ],
    render: ({ args }) => (
      <NutritionCard
        itemName={args.itemName} calories={args.calories}
        protein={args.protein} carbs={args.carbs} fat={args.fat}
        healthScore={args.healthScore} tips={args.tips}
      />
    ),
    handler: async () => "Rendered NutritionCard.",
  });

  useCopilotAction({
    name: "generateRecipe",
    description: "Generate a custom zero-waste recipe card below the recipe planner block.",
    parameters: [
      { name: "title", type: "string", required: true },
      { name: "prepTime", type: "string", required: false },
      { name: "cost", type: "string", required: false },
      { name: "wasteSaved", type: "string", required: false },
      { name: "ingredients", type: "array", items: { type: "string" }, required: true },
      { name: "instructions", type: "array", items: { type: "string" }, required: true },
      { name: "calories", type: "number", required: false },
      { name: "protein", type: "string", required: false },
      { name: "carbs", type: "string", required: false },
      { name: "fat", type: "string", required: false },
    ],
    handler: async ({ title, prepTime = "20 mins", cost = "$8.00", wasteSaved = "Zero Waste", ingredients, instructions, calories = 450, protein = "20g", carbs = "40g", fat = "15g" }) => {
      const safeIngredients = (ingredients || []).filter(isEdibleFoodItem);
      const newRec = {
        id: "rec-" + Date.now(),
        title,
        icon: "🧑‍🍳",
        prepTime,
        cost,
        wasteSaved,
        isExpanded: true,
        ingredients: safeIngredients.map((ing) => typeof ing === "string" ? { name: ing, isExpiring: false } : ing),
        instructions,
        macros: { calories, protein, carbs, fat, nutriScore: "A" },
      };
      setGeneratedRecipes((prev) => [newRec, ...prev]);
      setActiveTab("Recipes");
      return `Generated recipe card '${title}'.`;
    },
  });

  // ── Tab definitions ─────────────────────────────────────────────────────────
  const TABS = [
    { id: "Inventory",      label: "Inventory",      icon: "📦", badge: inventory.length,      badgeColor: "#007AFF" },
    { id: "Expiring",       label: "Expiring",        icon: "⏰", badge: urgentExpiryCount,      badgeColor: "#FF3B30" },
    { id: "Shopping List",  label: "Shopping",        icon: "🛒", badge: pendingShoppingCount,   badgeColor: "#34C759" },
    { id: "Timeline",       label: "Timeline",        icon: "📜", badge: timeline.length,        badgeColor: "#8E8E93" },
    { id: "Recipes",        label: "Recipes",         icon: "🧑‍🍳", badge: generatedRecipes.length, badgeColor: "#AF52DE" },
  ];

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh", background: "#F2F2F7", color: "#1C1C1E" }}>

      {/* ── App Header ── */}
      <header style={{
        background: "#FFFFFF", borderBottom: "1px solid #E5E5EA",
        padding: "0.7rem 1.25rem", display: "flex",
        justifyContent: "space-between", alignItems: "center",
        boxShadow: "0 1px 6px rgba(0,0,0,0.04)", gap: "1rem", flexWrap: "wrap",
        position: "sticky", top: 0, zIndex: 100,
      }}>

        {/* Brand + Location Picker */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexShrink: 0 }}>
          <div style={{
            width: 38, height: 38, borderRadius: "10px",
            background: "linear-gradient(135deg, #007AFF, #34C759)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: "1.2rem", boxShadow: "0 2px 8px rgba(0,122,255,0.3)",
          }}>🍳</div>
          <div>
            <h1 style={{ fontSize: "1.15rem", fontWeight: 700, color: "#1C1C1E", margin: 0, letterSpacing: "-0.01em" }}>
              Pantry Check
            </h1>
            <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", marginTop: "0.1rem" }}>
              <span style={{ fontSize: "0.7rem", color: "#8E8E93" }}>Location:</span>
              <select
                value={selectedLocation}
                onChange={(e) => setSelectedLocation(e.target.value)}
                style={{
                  background: "#F2F2F7", border: "1px solid #E5E5EA", borderRadius: "6px",
                  padding: "0.1rem 0.35rem", fontSize: "0.72rem", fontWeight: 600,
                  color: "#007AFF", cursor: "pointer",
                }}
              >
                {["All", "fridge", "freezer", "pantry", "cabinet"].map((loc) => (
                  <option key={loc} value={loc}>
                    {LOCATION_ICONS[loc]} {loc === "All" ? "All Locations" : loc.charAt(0).toUpperCase() + loc.slice(1)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <nav style={{ display: "flex", gap: "0.25rem", background: "#F2F2F7", padding: "0.2rem", borderRadius: "10px", flexWrap: "nowrap", overflowX: "auto" }}>
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`pill-tab ${activeTab === tab.id ? "active" : ""}`}
            >
              <span>{tab.icon}</span>
              <span style={{ display: "none" }}>{tab.label}</span>
              <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>{tab.label}</span>
              {tab.badge > 0 && (
                <span className="badge" style={{
                  background: activeTab === tab.id ? "#FFFFFF" : tab.badgeColor,
                  color: activeTab === tab.id ? tab.badgeColor : "#FFFFFF",
                }}>
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        {/* Action Buttons (Inventory tab only) */}
        {activeTab === "Inventory" && (
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexShrink: 0 }}>
            <button
              onClick={() => setIsEntryDialogOpen(true)}
              style={{
                background: "linear-gradient(135deg, #34C759, #30b350)",
                color: "#FFFFFF", border: "none", borderRadius: "8px",
                padding: "0.45rem 0.9rem", fontWeight: 700, fontSize: "0.85rem",
                cursor: "pointer", boxShadow: "0 2px 6px rgba(52,199,89,0.35)",
                display: "flex", alignItems: "center", gap: "0.3rem",
              }}
            >
              + Add Item
            </button>
            <button
              onClick={() => setIsScanReceiptModalOpen(true)}
              style={{
                background: "linear-gradient(135deg, #007AFF, #0056b3)",
                color: "#FFFFFF", border: "none", borderRadius: "8px",
                padding: "0.45rem 0.9rem", fontWeight: 700, fontSize: "0.85rem",
                cursor: "pointer", boxShadow: "0 2px 6px rgba(0,122,255,0.35)",
                display: "flex", alignItems: "center", gap: "0.35rem",
              }}
            >
              🧾 Scan Receipt
            </button>
          </div>
        )}
      </header>

      {/* ── Main Layout: Left Content + Right Chat ── */}
      <div style={{ display: "flex", flexDirection: "row", flex: 1, overflow: "hidden", minHeight: 0, height: "calc(100vh - 60px)" }}>

        {/* ── Left Panel ── */}
        <main style={{ flex: 1, padding: "1.25rem 1.5rem", overflowY: "auto", height: "100%" }}>

          {/* ══ TAB 1: Inventory Screen ══ */}
          {activeTab === "Inventory" && (
            <div className="animate-fade-in">
              {/* Summary Stats Row */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: "0.65rem", marginBottom: "1.1rem" }}>
                {[
                  { label: "Total Items", value: inventory.length, color: "#007AFF", icon: "📦" },
                  { label: "Expiring Soon", value: urgentExpiryCount, color: "#FF3B30", icon: "⚠️" },
                  { label: "Shopping", value: pendingShoppingCount, color: "#34C759", icon: "🛒" },
                  { label: "Timeline", value: timeline.length, color: "#8E8E93", icon: "📜" },
                ].map((stat) => (
                  <div key={stat.label} className="stat-card">
                    <span style={{ fontSize: "1.2rem" }}>{stat.icon}</span>
                    <span style={{ fontSize: "1.4rem", fontWeight: 700, color: stat.color, lineHeight: 1 }}>{stat.value}</span>
                    <span style={{ fontSize: "0.68rem", color: "#8E8E93", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.02em" }}>{stat.label}</span>
                  </div>
                ))}
              </div>

              {/* Search + Category Filter */}
              <div style={{ display: "flex", gap: "0.6rem", marginBottom: "1rem", alignItems: "center" }}>
                <div style={{ flex: 1, position: "relative" }}>
                  <span style={{ position: "absolute", left: "0.7rem", top: "50%", transform: "translateY(-50%)", color: "#8E8E93", fontSize: "0.9rem", pointerEvents: "none" }}>🔍</span>
                  <input
                    type="text"
                    placeholder="Search inventory..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{
                      width: "100%", background: "#FFFFFF", border: "1px solid #E5E5EA",
                      borderRadius: "8px", padding: "0.5rem 0.8rem 0.5rem 2rem",
                      color: "#1C1C1E", fontSize: "0.875rem", boxShadow: "0 1px 2px rgba(0,0,0,0.02)",
                    }}
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery("")}
                      style={{ position: "absolute", right: "0.6rem", top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: "#8E8E93", cursor: "pointer", fontSize: "1rem" }}
                    >✕</button>
                  )}
                </div>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  style={{
                    background: "#FFFFFF", border: "1px solid #E5E5EA", borderRadius: "8px",
                    padding: "0.5rem 0.75rem", color: "#1C1C1E", fontSize: "0.85rem", cursor: "pointer",
                  }}
                >
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>{cat === "All" ? "All Categories" : cat}</option>
                  ))}
                </select>
              </div>

              {/* Empty state */}
              {filteredInventory.length === 0 ? (
                <div className="empty-state">
                  <div style={{ fontSize: "3rem", marginBottom: "0.5rem" }}>📦</div>
                  <h3 style={{ fontSize: "1.05rem", fontWeight: 700, color: "#1C1C1E", marginBottom: "0.3rem" }}>
                    {searchQuery ? "No items match your search" : "Your inventory is empty"}
                  </h3>
                  <p style={{ fontSize: "0.85rem", color: "#8E8E93", marginBottom: "1.1rem" }}>
                    {searchQuery ? `Try a different search term` : "Tap + Add Item or scan a barcode to get started"}
                  </p>
                  {!searchQuery && (
                    <button
                      onClick={() => setIsEntryDialogOpen(true)}
                      style={{
                        background: "#34C759", color: "#FFFFFF", border: "none",
                        borderRadius: "8px", padding: "0.55rem 1.25rem",
                        fontWeight: 600, fontSize: "0.875rem", cursor: "pointer",
                        boxShadow: "0 2px 6px rgba(52,199,89,0.3)",
                      }}
                    >
                      + Add First Item
                    </button>
                  )}
                </div>
              ) : (
                /* Category-grouped inventory (collapsi­ble) */
                <div>
                  {Object.entries(groupedInventory).map(([cat, items]) => {
                    const isOpen = collapsedCategories[cat] !== true;
                    const expiryCount = items.filter((i) => {
                      const d = daysUntilExpiry(i.expirationDate);
                      return d !== null && d <= 2;
                    }).length;
                    const newCount = items.filter((i) => i.isNewIngested).length;

                    return (
                      <div key={cat} className="category-group">
                        <CategoryGroupHeader
                          name={cat} count={items.length}
                          newBadge={newCount} expiryBadge={expiryCount}
                          isOpen={isOpen} onToggle={() => toggleCategory(cat)}
                        />
                        {isOpen && (
                          <div style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                            gap: "0.75rem", padding: "0.75rem",
                          }}>
                            {items.map((item) => (
                              <InventoryCard
                                key={item.id}
                                item={item}
                                onFinish={() => handleFinishItem(item)}
                                onSpoil={() => handleSpoilItem(item.id)}
                                onDelete={() => handleDeleteItem(item)}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ══ TAB 2: Expiring Screen ══ */}
          {activeTab === "Expiring" && (
            <div className="animate-fade-in">
              {/* Header Banner */}
              <div style={{
                background: "#FFFFFF", borderRadius: "14px", padding: "1rem 1.25rem",
                border: "1px solid #E5E5EA", boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
                marginBottom: "1rem",
              }}>
                <h2 style={{ fontSize: "1.05rem", fontWeight: 700, color: "#1C1C1E", marginBottom: "0.2rem" }}>
                  ⏰ Expiration & Freshness Audit
                </h2>
                <p style={{ fontSize: "0.8rem", color: "#8E8E93" }}>
                  Pantry Check analyzes your inventory and lists only items needing your attention. Items are sorted into 5 alert categories.
                </p>
              </div>

              {/* 5 Alert categories in PantryCheck order */}
              {["checkExpiration", "expired", "checkSpoiled", "nearingExpiration", "stale"].map((key) => (
                <ExpirySectionCard
                  key={key}
                  bucketKey={key}
                  items={expiringBuckets[key]}
                  onSpoil={handleSpoilItem}
                  onFinish={(id) => {
                    const item = inventory.find((i) => i.id === id);
                    if (item) handleFinishItem(item);
                  }}
                />
              ))}

              {Object.values(expiringBuckets).every((b) => b.length === 0) && (
                <div className="empty-state">
                  <div style={{ fontSize: "2.5rem", marginBottom: "0.5rem" }}>✅</div>
                  <h3 style={{ fontSize: "1rem", fontWeight: 700, color: "#1C1C1E", marginBottom: "0.25rem" }}>All clear!</h3>
                  <p style={{ fontSize: "0.85rem", color: "#8E8E93" }}>No items currently need your attention.</p>
                </div>
              )}
            </div>
          )}

          {/* ══ TAB 3: Shopping List ══ */}
          {activeTab === "Shopping List" && (
            <div className="animate-fade-in" style={{ background: "#FFFFFF", borderRadius: "14px", padding: "1.25rem", border: "1px solid #E5E5EA", boxShadow: "0 1px 3px rgba(0,0,0,0.03)" }}>
              {/* Header */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "1rem" }}>
                <div>
                  <h2 style={{ fontSize: "1.05rem", fontWeight: 700, color: "#1C1C1E", margin: 0 }}>🛒 Smart Shopping List</h2>
                  <p style={{ fontSize: "0.78rem", color: "#8E8E93", marginTop: "0.15rem" }}>
                    Check off items as you place them in cart. Tap Checkout to add to inventory.
                  </p>
                </div>
                <div style={{ display: "flex", gap: "0.5rem", flexShrink: 0 }}>
                  <button
                    onClick={() => {
                      const name = prompt("Item to add to shopping list:");
                      if (name?.trim())
                        setShoppingList((prev) => [...prev, { id: "shop-" + Date.now(), name: name.trim(), quantity: "1 unit", completed: false }]);
                    }}
                    style={{ background: "#F2F2F7", border: "1px solid #E5E5EA", color: "#007AFF", borderRadius: "8px", padding: "0.4rem 0.75rem", fontSize: "0.8rem", fontWeight: 600, cursor: "pointer" }}
                  >
                    + Add
                  </button>
                  <button
                    onClick={() => {
                      const checked = shoppingList.filter((s) => s.completed);
                      if (!checked.length) { alert("No checked-off items to checkout."); return; }
                      const newItems = checked.map((s) => ({
                        id: "inv-" + Date.now() + "-" + Math.random().toString(36).substring(2, 5),
                        name: s.name, quantity: s.quantity || "1 unit",
                        category: "Grocery", location: "fridge",
                        expirationDate: new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0],
                        status: "Fresh", isNewIngested: true,
                      }));
                      setInventory((prev) => [...newItems, ...prev]);
                      setShoppingList((prev) => prev.filter((s) => !s.completed));
                    }}
                    style={{ background: "#34C759", border: "none", color: "#FFFFFF", borderRadius: "8px", padding: "0.4rem 0.85rem", fontSize: "0.8rem", fontWeight: 700, cursor: "pointer", boxShadow: "0 2px 6px rgba(52,199,89,0.3)" }}
                  >
                    Checkout ✓
                  </button>
                </div>
              </div>

              {/* Budget summary */}
              {shoppingList.length > 0 && (
                <div style={{ display: "flex", gap: "0.75rem", marginBottom: "0.85rem", padding: "0.6rem 0.8rem", background: "#F2F2F7", borderRadius: "8px" }}>
                  <span style={{ fontSize: "0.78rem", color: "#8E8E93" }}>
                    Total: <strong style={{ color: "#1C1C1E" }}>{shoppingList.length}</strong>
                  </span>
                  <span style={{ fontSize: "0.78rem", color: "#8E8E93" }}>
                    In cart: <strong style={{ color: "#34C759" }}>{shoppingList.filter((s) => s.completed).length}</strong>
                  </span>
                  <span style={{ fontSize: "0.78rem", color: "#8E8E93" }}>
                    Remaining: <strong style={{ color: "#007AFF" }}>{shoppingList.filter((s) => !s.completed).length}</strong>
                  </span>
                </div>
              )}

              {/* List */}
              {shoppingList.length === 0 ? (
                <div className="empty-state" style={{ margin: 0, border: "1px dashed #E5E5EA" }}>
                  <div style={{ fontSize: "2rem", marginBottom: "0.35rem" }}>🛒</div>
                  <p style={{ fontSize: "0.85rem", color: "#8E8E93" }}>Your shopping list is empty. Ask the agent to generate one or add items manually.</p>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                  {/* Unchecked first */}
                  {[false, true].map((completedGroup) => {
                    const groupItems = shoppingList.filter((s) => s.completed === completedGroup);
                    if (!groupItems.length) return null;
                    return (
                      <div key={String(completedGroup)}>
                        {completedGroup && <div style={{ fontSize: "0.72rem", color: "#8E8E93", fontWeight: 600, textTransform: "uppercase", margin: "0.5rem 0 0.35rem", letterSpacing: "0.04em" }}>In Cart</div>}
                        {groupItems.map((item) => (
                          <div
                            key={item.id}
                            className="shop-item"
                            style={{
                              display: "flex", alignItems: "center", justifyContent: "space-between",
                              padding: "0.65rem 0.85rem", background: item.completed ? "#F2F2F7" : "#FFFFFF",
                              borderRadius: "8px", border: "1px solid #E5E5EA", marginBottom: "0.35rem",
                              opacity: item.completed ? 0.7 : 1,
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
                              <input
                                type="checkbox"
                                checked={item.completed}
                                onChange={(e) => setShoppingList((prev) => prev.map((i) => i.id === item.id ? { ...i, completed: e.target.checked } : i))}
                                style={{ width: "17px", height: "17px", cursor: "pointer", accentColor: "#007AFF" }}
                              />
                              <span className={item.completed ? "completed-strike" : ""} style={{ fontSize: "0.9rem", fontWeight: 600, color: "#1C1C1E" }}>
                                {item.name}
                                <span style={{ color: "#8E8E93", fontWeight: 400, fontSize: "0.78rem", marginLeft: "0.4rem" }}>({item.quantity})</span>
                              </span>
                            </div>
                            <button
                              onClick={() => setShoppingList((prev) => prev.filter((i) => i.id !== item.id))}
                              style={{ background: "none", border: "none", color: "#FF3B30", fontSize: "0.85rem", cursor: "pointer", fontWeight: 700 }}
                            >✕</button>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ══ TAB 4: Timeline / History ══ */}
          {activeTab === "Timeline" && (
            <div className="animate-fade-in" style={{ background: "#FFFFFF", borderRadius: "14px", padding: "1.25rem", border: "1px solid #E5E5EA", boxShadow: "0 1px 3px rgba(0,0,0,0.03)" }}>
              <h2 style={{ fontSize: "1.05rem", fontWeight: 700, color: "#1C1C1E", marginBottom: "0.2rem" }}>📜 Timeline History</h2>
              <p style={{ fontSize: "0.8rem", color: "#8E8E93", marginBottom: "1rem" }}>
                Log of items marked as finished or spoiled. Tap Undo to restore any item back to active inventory.
              </p>

              {timeline.length === 0 ? (
                <div className="empty-state" style={{ margin: 0, border: "1px dashed #E5E5EA" }}>
                  <div style={{ fontSize: "2rem", marginBottom: "0.35rem" }}>📜</div>
                  <p style={{ fontSize: "0.85rem", color: "#8E8E93" }}>No history yet. Items marked Finished or Spoiled will appear here.</p>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                  {timeline.map((item) => {
                    const meta = STATUS_META[item.status] || STATUS_META.Finished;
                    return (
                      <div
                        key={item.id + (item.loggedAt || "")}
                        style={{
                          display: "flex", alignItems: "center", justifyContent: "space-between",
                          padding: "0.65rem 0.85rem", background: "#F2F2F7",
                          borderRadius: "8px", border: "1px solid #E5E5EA",
                        }}
                      >
                        <div>
                          <span style={{ fontWeight: 600, color: "#1C1C1E", fontSize: "0.875rem" }}>{item.name}</span>
                          <span className="badge" style={{ background: meta.bg, color: meta.color, marginLeft: "0.5rem" }}>
                            {item.status}
                          </span>
                          {item.loggedAt && (
                            <div style={{ fontSize: "0.7rem", color: "#8E8E93", marginTop: "0.15rem" }}>
                              {new Date(item.loggedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                            </div>
                          )}
                        </div>
                        <button
                          onClick={() => {
                            setTimeline((prev) => prev.filter((i) => i.id !== item.id || i.loggedAt !== item.loggedAt));
                            setInventory((prev) => [{ ...item, status: "Fresh", isNewIngested: true, loggedAt: undefined }, ...prev]);
                          }}
                          style={{ background: "#007AFF", color: "#FFFFFF", border: "none", borderRadius: "6px", padding: "0.3rem 0.65rem", fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}
                        >
                          ↩ Undo
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ══ TAB 5: Recipes ══ */}
          {activeTab === "Recipes" && (
            <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
              <div style={{ background: "#FFFFFF", borderRadius: "14px", padding: "1.5rem", border: "1px solid #E5E5EA", boxShadow: "0 1px 3px rgba(0,0,0,0.03)" }}>
                <h2 style={{ fontSize: "1.05rem", fontWeight: 700, color: "#1C1C1E", marginBottom: "0.2rem" }}>🧑‍🍳 Zero-Waste Recipe Planner</h2>
                <p style={{ fontSize: "0.85rem", color: "#8E8E93", marginBottom: "1.25rem" }}>
                  Tap any preset below or ask Pantry Chef in the sidebar to generate custom recipes using your current inventory — prioritizing expiring items!
                </p>

                {/* Clickable Quick Prompts */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                  {[
                    { icon: "⚠️", title: "Use Expiring Items", desc: "Suggest meals using items expiring soon", prompt: "make a recipe from my expiring items", type: "expiring" },
                    { icon: "💰", title: "Budget Meals", desc: "Recipes under $15 from what's in stock", prompt: "suggest budget meals under $15 from what's in stock", type: "budget" },
                    { icon: "🥗", title: "Zero Waste", desc: "Use everything — avoid throwing away", prompt: "create a zero-waste recipe using all my items to avoid throwing away", type: "zerowaste" },
                    { icon: "📊", title: "Nutrition Analysis", desc: "Get macros + Nutri-Score for an item", prompt: "analyze nutrition and macros for my pantry items", type: "nutrition" },
                  ].map((card) => (
                    <div
                      key={card.title}
                      onClick={() => handleQuickRecipePrompt(card.prompt, card.type)}
                      style={{
                        padding: "0.9rem 1rem",
                        border: "1px solid #E5E5EA",
                        borderRadius: "12px",
                        background: "#F9F9FB",
                        cursor: "pointer",
                        transition: "all 0.18s ease-in-out",
                        boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = "#007AFF";
                        e.currentTarget.style.transform = "translateY(-2px)";
                        e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,122,255,0.12)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = "#E5E5EA";
                        e.currentTarget.style.transform = "none";
                        e.currentTarget.style.boxShadow = "0 1px 3px rgba(0,0,0,0.02)";
                      }}
                    >
                      <div style={{ fontSize: "1.5rem", marginBottom: "0.3rem" }}>{card.icon}</div>
                      <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "#1C1C1E", marginBottom: "0.2rem" }}>{card.title}</div>
                      <div style={{ fontSize: "0.76rem", color: "#8E8E93", lineHeight: 1.3 }}>{card.desc}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 📖 Generated Recipes Section (Expand/Collapse Block Type) */}
              {generatedRecipes.length > 0 && (
                <div style={{ background: "#FFFFFF", borderRadius: "14px", padding: "1.25rem", border: "1px solid #E5E5EA", boxShadow: "0 1px 3px rgba(0,0,0,0.03)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
                    <h3 style={{ fontSize: "0.98rem", fontWeight: 700, color: "#1C1C1E", margin: 0 }}>
                      📖 Generated Zero-Waste Recipes ({generatedRecipes.length})
                    </h3>
                    <button
                      onClick={() => setGeneratedRecipes([])}
                      style={{ background: "none", border: "none", color: "#FF3B30", fontSize: "0.78rem", fontWeight: 600, cursor: "pointer" }}
                    >
                      Clear All
                    </button>
                  </div>

                  {generatedRecipes.map((rec) => (
                    <RecipeAccordionCard
                      key={rec.id}
                      recipe={rec}
                      onToggleExpand={() =>
                        setGeneratedRecipes((prev) =>
                          prev.map((r) => (r.id === rec.id ? { ...r, isExpanded: !r.isExpanded } : r))
                        )
                      }
                      onDelete={() =>
                        setGeneratedRecipes((prev) => prev.filter((r) => r.id !== rec.id))
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </main>

        {/* ── Right Panel: Copilot Agent Sidebar (382px Wide Isolated Context) ── */}
        <aside style={{
          width: "382px",
          minWidth: "382px",
          maxWidth: "382px",
          flexShrink: 0,
          height: "100%",
          background: "#FFFFFF",
          borderLeft: "1px solid #E5E5EA",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          position: "relative",
        }}>
          <div style={{ padding: "0.85rem 1rem", borderBottom: "1px solid #E5E5EA", background: "#F9F9FB", display: "flex", alignItems: "center", gap: "0.5rem", flexShrink: 0 }}>
            <div style={{ width: 28, height: 28, borderRadius: "7px", background: "linear-gradient(135deg, #007AFF, #34C759)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.9rem" }}>🤖</div>
            <div>
              <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "#1C1C1E" }}>Pantry Agent</div>
              <div style={{ fontSize: "0.68rem", color: "#34C759", display: "flex", alignItems: "center", gap: "0.25rem" }}>
                <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#34C759", display: "inline-block" }} />
                Active
              </div>
            </div>
          </div>
          <ChatImageUpload />
          <CopilotChat
            agentId="pantry_chef"
            className="copilotKitChat"
            style={{ height: "100%", width: "100%", flex: 1, overflow: "hidden" }}
            instructions="You are Pantry Chef, an intelligent kitchen assistant. Help users manage inventory, suggest zero-waste recipes, track nutrition, and control the UI via frontend tools. Be concise and action-oriented. When the user shares images (as base64 data URLs), analyse them to identify food items, receipts, or barcodes and respond helpfully."
            labels={{
              title: "🤖 Pantry Agent Assistant",
              initial: "👋 I'm watching your pantry in real-time. I can help you manage inventory, track expiring items, build shopping lists, and suggest zero-waste recipes.\n\nWhat would you like to do?",
              placeholder: "Ask Pantry Chef...",
            }}
          />
        </aside>
      </div>

      {/* ── Modals ── */}
      <AddEntryDialog
        isOpen={isEntryDialogOpen}
        onClose={() => setIsEntryDialogOpen(false)}
        onSelectMode={(mode) => {
          setAddItemMode(mode);
          setIsAddItemModalOpen(true);
        }}
      />

      <AddItemModal
        isOpen={isAddItemModalOpen}
        onClose={() => setIsAddItemModalOpen(false)}
        mode={addItemMode}
        onAddItem={(newItem) => {
          if (sync && sync.addItem) {
            sync.addItem(newItem);
          } else {
            setInventory((prev) => [newItem, ...prev]);
          }
        }}
      />

      <ScanReceiptModal
        isOpen={isScanReceiptModalOpen}
        onClose={() => setIsScanReceiptModalOpen(false)}
        onCommitReceiptItems={handleCommitReceiptItems}
      />

      <ConfirmModal
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        message={confirmState.message}
        onConfirm={confirmState.action}
        onCancel={() => setConfirmState({ isOpen: false, title: "", message: "", action: null })}
      />
    </div>
  );
}

export default PantryWorkspace;
