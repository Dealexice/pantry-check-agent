import React from "react";

/**
 * ConfirmModal - Security Guardrail Component for Destructive Actions (iOS Theme)
 * Enforces security rules requiring user confirmation before destructive agent calls execute.
 *
 * ponytail: Clean modal pattern using iOS color tokens.
 */
export function ConfirmModal({ isOpen, title = "Confirm Destructive Action", message, onConfirm, onCancel }) {
  if (!isOpen) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.4)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 2000,
        padding: "1rem",
      }}
      onClick={onCancel}
    >
      <div
        style={{
          background: "#FFFFFF",
          border: "1px solid #E5E5EA",
          borderRadius: "14px",
          width: "100%",
          maxWidth: "420px",
          padding: "1.5rem",
          boxShadow: "0 10px 30px rgba(0, 0, 0, 0.12)",
          color: "#1C1C1E",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.75rem" }}>
          <div
            style={{
              background: "rgba(255, 59, 48, 0.1)",
              color: "#FF3B30",
              borderRadius: "50%",
              width: "36px",
              height: "36px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "1.2rem",
              fontWeight: 700,
            }}
          >
            ⚠️
          </div>
          <h3 style={{ fontSize: "1.1rem", fontWeight: 700, color: "#FF3B30" }}>{title}</h3>
        </div>

        <p style={{ fontSize: "0.875rem", color: "#8E8E93", marginBottom: "1.25rem", lineHeight: 1.5 }}>
          {message || "Are you sure you want to proceed with this destructive operation? This cannot be undone."}
        </p>

        <div style={{ display: "flex", gap: "0.75rem", justifyContent: "flex-end" }}>
          <button
            onClick={onCancel}
            style={{
              background: "#F2F2F7",
              border: "1px solid #E5E5EA",
              color: "#1C1C1E",
              borderRadius: "8px",
              padding: "0.6rem 1rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            style={{
              background: "#FF3B30",
              border: "none",
              color: "#FFF",
              borderRadius: "8px",
              padding: "0.6rem 1.2rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Confirm Delete
          </button>
        </div>
      </div>
    </div>
  );
}

export default ConfirmModal;
