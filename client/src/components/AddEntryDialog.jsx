import React from "react";

/**
 * AddEntryDialog - Section 6 Entry Mode Dialog
 * Opens when the user clicks the "Add item" button on the Inventory screen.
 *
 * ponytail: Accessible modal overlay with simple state handling.
 */
export function AddEntryDialog({ isOpen, onClose, onSelectMode }) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4"
      onClick={onClose}
      style={{ backdropFilter: "blur(4px)" }}
    >
      <div
        className="bg-white rounded-xl shadow-xl w-full max-w-sm p-6 relative border border-gray-200"
        style={{
          borderRadius: "14px",
          boxShadow: "0 10px 30px rgba(0, 0, 0, 0.12)",
          backgroundColor: "#FFFFFF",
          color: "#1C1C1E",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "0.25rem", color: "#1C1C1E" }}>
          Choose Entry Mode
        </h3>
        <p style={{ fontSize: "0.8rem", color: "#8E8E93", marginBottom: "1.25rem" }}>
          Select how you want to log your product.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
          <button
            onClick={() => {
              onClose();
              onSelectMode("scan");
            }}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "1rem 0.5rem",
              border: "1px solid #E5E5EA",
              borderRadius: "12px",
              backgroundColor: "#F2F2F7",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
          >
            <span style={{ fontSize: "1.5rem", marginBottom: "0.25rem" }}>📸</span>
            <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "#007AFF" }}>Scan Barcode</span>
          </button>

          <button
            onClick={() => {
              onClose();
              onSelectMode("manual");
            }}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "1rem 0.5rem",
              border: "1px solid #E5E5EA",
              borderRadius: "12px",
              backgroundColor: "#F2F2F7",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
          >
            <span style={{ fontSize: "1.5rem", marginBottom: "0.25rem" }}>📝</span>
            <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "#007AFF" }}>Manually Add</span>
          </button>
        </div>

        <button
          onClick={onClose}
          style={{
            position: "absolute",
            top: "1rem",
            right: "1rem",
            background: "none",
            border: "none",
            color: "#8E8E93",
            fontSize: "1.1rem",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          ✕
        </button>
      </div>
    </div>
  );
}

export default AddEntryDialog;
