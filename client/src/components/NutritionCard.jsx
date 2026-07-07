import React from "react";

/**
 * NutritionCard - Generative UI Component (iOS Theme)
 * Rendered dynamically in Copilot chat bubbles when Nutritionist Agent evaluates items.
 *
 * ponytail: Pure functional UI component styled using iOS color tokens.
 */
export function NutritionCard({ itemName, calories, protein, carbs, fat, healthScore = 85, tips = [] }) {
  return (
    <div
      style={{
        background: "#FFFFFF",
        border: "1px solid #E5E5EA",
        borderRadius: "14px",
        padding: "1.25rem",
        marginTop: "0.75rem",
        marginBottom: "0.75rem",
        color: "#1C1C1E",
        boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
        maxWidth: "420px",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
        <div>
          <span style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.5px", color: "#34C759", fontWeight: 700 }}>
            🥗 Nutrition Breakdown
          </span>
          <h3 style={{ fontSize: "1.1rem", fontWeight: 700, margin: "0.2rem 0 0 0", color: "#1C1C1E" }}>{itemName || "Food Item"}</h3>
        </div>
        <div
          style={{
            background: "rgba(52, 199, 89, 0.12)",
            border: "1px solid #34C759",
            color: "#34C759",
            borderRadius: "999px",
            padding: "0.25rem 0.65rem",
            fontSize: "0.75rem",
            fontWeight: 700,
          }}
        >
          Score {healthScore}/100
        </div>
      </div>

      {/* Macros Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "0.5rem", marginBottom: "1rem", textAlign: "center" }}>
        <div style={{ background: "#F2F2F7", padding: "0.5rem", borderRadius: "8px" }}>
          <div style={{ fontSize: "0.7rem", color: "#8E8E93" }}>Calories</div>
          <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "#FF9500" }}>{calories ?? 180} kcal</div>
        </div>
        <div style={{ background: "#F2F2F7", padding: "0.5rem", borderRadius: "8px" }}>
          <div style={{ fontSize: "0.7rem", color: "#8E8E93" }}>Protein</div>
          <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "#007AFF" }}>{protein ?? "12g"}</div>
        </div>
        <div style={{ background: "#F2F2F7", padding: "0.5rem", borderRadius: "8px" }}>
          <div style={{ fontSize: "0.7rem", color: "#8E8E93" }}>Carbs</div>
          <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "#34C759" }}>{carbs ?? "24g"}</div>
        </div>
        <div style={{ background: "#F2F2F7", padding: "0.5rem", borderRadius: "8px" }}>
          <div style={{ fontSize: "0.7rem", color: "#8E8E93" }}>Fat</div>
          <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "#FF3B30" }}>{fat ?? "4g"}</div>
        </div>
      </div>

      {/* Tips */}
      {tips && tips.length > 0 && (
        <div style={{ background: "rgba(0, 122, 255, 0.08)", padding: "0.6rem 0.8rem", borderRadius: "8px", fontSize: "0.8rem" }}>
          <span style={{ fontWeight: 700, color: "#007AFF" }}>💡 Nutrition Tip: </span>
          <span style={{ color: "#1C1C1E" }}>{tips[0]}</span>
        </div>
      )}
    </div>
  );
}

export default NutritionCard;
