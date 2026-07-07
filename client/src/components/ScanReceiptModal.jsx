import React, { useState, useEffect, useRef } from "react";

// Logical Sorting Firewall Mapping Constants
const DRY_GOODS_CATEGORIES = ["Dairy", "Bakery", "Pantry Staples", "Beverages", "Grocery", "Other"];
const FRESH_GOODS_CATEGORIES = ["Meat", "Produce", "Frozen"];
const NON_FOOD_KEYWORDS = [
  "cleaner", "clean", "softener", "soap", "detergent", "bleach", "fabric",
  "baking cases", "paper", "foil", "tissue", "wipes", "shampoo", "sponge",
  "trash", "bag", "sanitizer", "disinfectant", "toilet", "towel", "wrap"
];

/**
 * Categorize item & assign automated destination index based on Logical Sorting Firewall Schema:
 * - Dry goods ("Dairy", "Bakery", "Other", etc.) -> location: "pantry"
 * - Fresh goods ("Meat", "Produce", etc.) -> location: "fridge"
 * - Non-food grocery items or cleaning materials -> location: "cabinet"
 */
export function sortAndIndexItem(name, rawCategory) {
  const cleanName = (name || "").trim();
  if (!cleanName) return null;

  const lowerName = cleanName.toLowerCase();
  const isNonFood = NON_FOOD_KEYWORDS.some((kw) => lowerName.includes(kw));

  if (isNonFood) {
    return {
      name: cleanName,
      category: "Cleaning",
      location: "cabinet",
    };
  }

  const category = rawCategory || "Other";

  if (FRESH_GOODS_CATEGORIES.includes(category)) {
    return {
      name: cleanName,
      category,
      location: "fridge",
    };
  }

  // Dry goods default to pantry
  return {
    name: cleanName,
    category: DRY_GOODS_CATEGORIES.includes(category) ? category : "Other",
    location: "pantry",
  };
}

/**
 * ScanReceiptModal Component
 * Provides rectangular camera viewport module, white circle capture trigger,
 * asset processing queue row with discard (x) button, lightbox visualization,
 * and Logical Sorting Firewall Schema.
 */
export default function ScanReceiptModal({ isOpen, onClose, onCommitReceiptItems }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  const [hasCameraStream, setHasCameraStream] = useState(false);
  const [streamError, setStreamError] = useState(null);
  const [capturedFrames, setCapturedFrames] = useState([]);
  const [lightboxFrame, setLightboxFrame] = useState(null);
  const [parsedItems, setParsedItems] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [analyticsError, setAnalyticsError] = useState(null);
  const [manualInputText, setManualInputText] = useState("");

  // 1. Setup Camera Access
  useEffect(() => {
    let activeStream = null;
    if (isOpen) {
      setStreamError(null);
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        navigator.mediaDevices
          .getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } })
          .then((stream) => {
            activeStream = stream;
            if (videoRef.current) {
              videoRef.current.srcObject = stream;
              videoRef.current.play().catch(() => {});
              setHasCameraStream(true);
            }
          })
          .catch((err) => {
            console.warn("Camera access fallback:", err);
            setStreamError("Camera hardware unavailable — tap trigger or upload photo below.");
            setHasCameraStream(false);
          });
      } else {
        setStreamError("MediaDevices API unavailable.");
      }
    }

    return () => {
      if (activeStream) {
        activeStream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  // 2. Capture Frame Action (via stylized white circle trigger button)
  const handleCaptureFrame = () => {
    let dataUrl = null;

    if (hasCameraStream && videoRef.current && canvasRef.current) {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    } else {
      // Fallback sample frame canvas generation if hardware camera unavailable
      const canvas = document.createElement("canvas");
      canvas.width = 400;
      canvas.height = 300;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#1E293B";
      ctx.fillRect(0, 0, 400, 300);
      ctx.fillStyle = "#60A5FA";
      ctx.font = "bold 16px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`Captured Receipt Frame #${capturedFrames.length + 1}`, 200, 150);
      dataUrl = canvas.toDataURL("image/jpeg");
    }

    const newFrame = {
      id: "frame-" + Date.now() + "-" + Math.random().toString(36).substr(2, 4),
      dataUrl,
      timestamp: new Date().toLocaleTimeString(),
    };

    setCapturedFrames((prev) => [...prev, newFrame]);
  };

  // Handle file upload fallback
  const handleFileUpload = (e) => {
    const files = Array.from(e.target.files || []);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (evt) => {
        setCapturedFrames((prev) => [
          ...prev,
          {
            id: "frame-upload-" + Date.now() + "-" + Math.random().toString(36).substr(2, 4),
            dataUrl: evt.target.result,
            timestamp: new Date().toLocaleTimeString(),
          },
        ]);
      };
      reader.readAsDataURL(file);
    });
  };

  // Remove photo frame from queue
  const handleDiscardFrame = (frameId) => {
    setCapturedFrames((prev) => prev.filter((f) => f.id !== frameId));
  };

  // Deep Structural Analytics & Logical Sorting Firewall Digestion
  const handleRunAnalytics = async () => {
    if (capturedFrames.length === 0 && !manualInputText.trim()) return;

    setIsProcessing(true);
    setAnalyticsError(null);
    setParsedItems([]);

    try {
      let rawItems = [];

      if (capturedFrames.length > 0) {
        // Post images to python backend receipt reading agent
        const res = await fetch("http://localhost:8000/api/analyze-receipt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ images: capturedFrames.map((f) => f.dataUrl) }),
        });
        if (!res.ok) {
          throw new Error(`Server error: ${res.status} ${res.statusText}`);
        }
        const data = await res.json();
        rawItems = data.items || [];
        if (rawItems.length === 0) {
          setAnalyticsError("No items detected in the receipt image. Try a clearer photo or use the text input below.");
        }
      } else if (manualInputText.trim()) {
        const lines = manualInputText.trim().split("\n").filter((l) => l.trim());
        lines.forEach((line) => {
          const parts = line.split("-").map((p) => p.trim());
          rawItems.push({
            name: parts[0],
            category: parts[1] || "Other",
            quantity: "1 unit",
          });
        });
      }

      const validatedObjects = [];
      rawItems.forEach((item) => {
        const indexed = sortAndIndexItem(item.name, item.category);
        if (indexed) {
          validatedObjects.push({
            id: "digest-" + Date.now() + "-" + Math.random().toString(36).substr(2, 5),
            name: indexed.name,
            category: indexed.category,
            location: indexed.location,
            quantity: item.quantity || "1 unit",
            expirationDate: new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0],
          });
        }
      });

      setParsedItems(validatedObjects);
    } catch (e) {
      console.error("Structural receipt analysis failed:", e);
      setAnalyticsError(e.message || "Failed to connect to analytics server. Is the Python backend running on port 8000?");
      setParsedItems([]);
    } finally {
      setIsProcessing(false);
    }
  };

  // Commit Parsed Items to Active Inventory
  const handleCommit = () => {
    if (parsedItems.length === 0) return;
    onCommitReceiptItems(parsedItems);
    setCapturedFrames([]);
    setParsedItems([]);
    onClose();
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.65)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        padding: "1rem",
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "#FFFFFF",
          border: "1px solid #E5E5EA",
          borderRadius: "16px",
          width: "100%",
          maxWidth: "520px",
          maxHeight: "92vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          boxShadow: "0 20px 50px rgba(0,0,0,0.2)",
          color: "#1C1C1E",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: "1rem 1.25rem",
            borderBottom: "1px solid #E5E5EA",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            background: "#F9F9FB",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span style={{ fontSize: "1.3rem" }}>🧾</span>
            <div>
              <h2 style={{ fontSize: "1.05rem", fontWeight: 700, margin: 0, color: "#1C1C1E" }}>
                Scan Receipt & Indexing Firewall
              </h2>
              <p style={{ fontSize: "0.72rem", color: "#8E8E93", margin: 0 }}>
                Capture frames to analyze receipt text & route storage targets automatically
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              fontSize: "1.3rem",
              color: "#8E8E93",
              cursor: "pointer",
            }}
          >
            ✕
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: "1.25rem", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: "1rem" }}>
          
          {/* Centered Rectangular Camera Viewport Overlay Module */}
          <div
            style={{
              position: "relative",
              width: "100%",
              height: "230px",
              backgroundColor: "#000000",
              borderRadius: "14px",
              overflow: "hidden",
              border: "2px solid #007AFF",
              boxShadow: "0 4px 14px rgba(0, 122, 255, 0.2)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <canvas ref={canvasRef} style={{ display: "none" }} />
            
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                display: hasCameraStream ? "block" : "none",
              }}
            />

            {!hasCameraStream && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background: "radial-gradient(circle at center, #1E293B 0%, #0F172A 100%)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#FFFFFF",
                  padding: "1rem",
                  textAlign: "center",
                }}
              >
                <div style={{ fontSize: "2.5rem", marginBottom: "0.2rem" }}>🧾</div>
                <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "#60A5FA" }}>
                  Receipt Viewport Ready
                </div>
                {streamError && (
                  <div style={{ fontSize: "0.72rem", color: "#94A3B8", marginTop: "0.25rem" }}>
                    {streamError}
                  </div>
                )}
              </div>
            )}

            {/* Stylized White Circle Capture Trigger Button at lower absolute center edge */}
            <button
              onClick={handleCaptureFrame}
              title="Capture Photo Frame"
              style={{
                position: "absolute",
                bottom: "14px",
                left: "50%",
                transform: "translateX(-50%)",
                width: "56px",
                height: "56px",
                borderRadius: "50%",
                backgroundColor: "#FFFFFF",
                border: "4px solid rgba(0, 122, 255, 0.6)",
                boxShadow: "0 4px 14px rgba(0,0,0,0.4)",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                zIndex: 20,
              }}
            >
              <div style={{ width: "42px", height: "42px", borderRadius: "50%", border: "2px solid #007AFF", backgroundColor: "#FFFFFF" }} />
            </button>
          </div>

          {/* ── Receipt Items: shown directly below camera after analytics run ── */}
          {isProcessing && (
            <div
              style={{
                background: "#F2F2F7",
                borderRadius: "12px",
                padding: "1rem",
                border: "1px solid #E5E5EA",
                display: "flex",
                alignItems: "center",
                gap: "0.6rem",
                fontSize: "0.82rem",
                color: "#8E8E93",
              }}
            >
              <span style={{ fontSize: "1.1rem", animation: "spin 1s linear infinite" }}>⏳</span>
              Analyzing receipt — reading items…
            </div>
          )}

          {analyticsError && (
            <div
              style={{
                background: "rgba(255,59,48,0.08)",
                borderRadius: "12px",
                padding: "0.75rem 1rem",
                border: "1px solid rgba(255,59,48,0.25)",
                fontSize: "0.8rem",
                color: "#FF3B30",
                fontWeight: 600,
              }}
            >
              ⚠️ {analyticsError}
            </div>
          )}

          {parsedItems.length > 0 && (
            <div style={{ background: "#F2F2F7", borderRadius: "12px", padding: "0.85rem", border: "1px solid #E5E5EA" }}>
              <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "#1C1C1E", marginBottom: "0.5rem" }}>
                ✅ Validated Items from Receipt ({parsedItems.length})
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem", maxHeight: "200px", overflowY: "auto" }}>
                {parsedItems.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      background: "#FFFFFF",
                      padding: "0.5rem 0.75rem",
                      borderRadius: "8px",
                      border: "1px solid #E5E5EA",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontSize: "0.8rem",
                    }}
                  >
                    <div>
                      <strong style={{ color: "#1C1C1E" }}>{item.name}</strong>
                      <span style={{ color: "#8E8E93", marginLeft: "0.4rem" }}>({item.category})</span>
                      <div style={{ fontSize: "0.7rem", color: "#8E8E93", marginTop: "0.1rem" }}>{item.quantity}</div>
                    </div>
                    <span
                      style={{
                        padding: "0.2rem 0.55rem",
                        borderRadius: "6px",
                        fontSize: "0.7rem",
                        fontWeight: 700,
                        background:
                          item.location === "fridge"
                            ? "rgba(52,199,89,0.12)"
                            : item.location === "cabinet"
                            ? "rgba(255,59,48,0.12)"
                            : "rgba(0,122,255,0.12)",
                        color:
                          item.location === "fridge"
                            ? "#34C759"
                            : item.location === "cabinet"
                            ? "#FF3B30"
                            : "#007AFF",
                        whiteSpace: "nowrap",
                      }}
                    >
                      📍 {item.location}
                    </span>
                  </div>
                ))}
              </div>

              <button
                onClick={handleCommit}
                style={{
                  width: "100%",
                  marginTop: "0.75rem",
                  padding: "0.6rem",
                  background: "#34C759",
                  color: "#FFFFFF",
                  border: "none",
                  borderRadius: "8px",
                  fontWeight: 700,
                  fontSize: "0.85rem",
                  cursor: "pointer",
                  boxShadow: "0 2px 6px rgba(52,199,89,0.3)",
                }}
              >
                ✓ Commit {parsedItems.length} Item{parsedItems.length !== 1 ? "s" : ""} to Inventory
              </button>
            </div>
          )}

          {/* Asset Processing Queue Row */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
              <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#1C1C1E" }}>
                Asset Processing Queue ({capturedFrames.length} frames)
              </span>
              <label style={{ fontSize: "0.75rem", color: "#007AFF", fontWeight: 600, cursor: "pointer" }}>
                + Upload Photo
                <input type="file" accept="image/*" multiple onChange={handleFileUpload} style={{ display: "none" }} />
              </label>
            </div>

            {capturedFrames.length === 0 ? (
              <div
                style={{
                  padding: "0.85rem",
                  background: "#F2F2F7",
                  borderRadius: "10px",
                  border: "1px dashed #D1D1D6",
                  textAlign: "center",
                  fontSize: "0.78rem",
                  color: "#8E8E93",
                }}
              >
                No photo frames captured yet. Tap the white circle trigger button to capture frames.
              </div>
            ) : (
              <div style={{ display: "flex", gap: "0.6rem", overflowX: "auto", paddingBottom: "0.4rem" }}>
                {capturedFrames.map((frame) => (
                  <div
                    key={frame.id}
                    onClick={() => setLightboxFrame(frame)}
                    style={{
                      position: "relative",
                      width: "68px",
                      height: "68px",
                      borderRadius: "10px",
                      overflow: "hidden",
                      border: "2px solid #007AFF",
                      flexShrink: 0,
                      cursor: "pointer",
                      boxShadow: "0 2px 6px rgba(0,0,0,0.1)",
                    }}
                  >
                    <img src={frame.dataUrl} alt="Receipt Frame" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    
                    {/* Absolute top-right positioned "x" button to discard photo frame */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDiscardFrame(frame.id);
                      }}
                      title="Discard frame"
                      style={{
                        position: "absolute",
                        top: "-5px",
                        right: "-5px",
                        backgroundColor: "#FF3B30",
                        color: "#FFFFFF",
                        width: "20px",
                        height: "20px",
                        borderRadius: "50%",
                        border: "none",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "11px",
                        fontWeight: "bold",
                        cursor: "pointer",
                        zIndex: 30,
                        boxShadow: "0 2px 4px rgba(0,0,0,0.3)",
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Deep Analytics Trigger Button */}
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button
              onClick={handleRunAnalytics}
              disabled={isProcessing || (capturedFrames.length === 0 && !manualInputText.trim())}
              style={{
                flex: 1,
                padding: "0.65rem",
                borderRadius: "10px",
                border: "none",
                background: isProcessing
                  ? "#8E8E93"
                  : capturedFrames.length > 0 || manualInputText.trim()
                  ? "linear-gradient(135deg, #007AFF, #0056b3)"
                  : "#E5E5EA",
                color: capturedFrames.length > 0 || manualInputText.trim() || isProcessing ? "#FFFFFF" : "#8E8E93",
                fontWeight: 700,
                fontSize: "0.85rem",
                cursor: capturedFrames.length > 0 || manualInputText.trim() ? "pointer" : "not-allowed",
                boxShadow: "0 2px 8px rgba(0,122,255,0.25)",
                transition: "all 0.15s ease",
              }}
            >
              {isProcessing ? "⏳ Analyzing Receipt Data…" : "🔍 Run Structural Analytics"}
            </button>
          </div>

          {/* Optional Text OCR input fallback */}
          <div>
            <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "#8E8E93", display: "block", marginBottom: "0.25rem" }}>
              Receipt Text Input (Optional OCR Override):
            </label>
            <textarea
              rows={2}
              value={manualInputText}
              onChange={(e) => setManualInputText(e.target.value)}
              placeholder={"e.g. Whole Milk - Dairy\nSourdough Bread - Bakery\nFlash Cleaner - Cleaning"}
              style={{
                width: "100%",
                padding: "0.5rem",
                fontSize: "0.78rem",
                borderRadius: "8px",
                border: "1px solid #E5E5EA",
                background: "#F9F9FB",
                boxSizing: "border-box",
              }}
            />
          </div>

        </div>
      </div>

      {/* Lightbox Modal Visualization */}
      {lightboxFrame && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.85)",
            backdropFilter: "blur(8px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1100,
            padding: "1.5rem",
          }}
          onClick={() => setLightboxFrame(null)}
        >
          <div
            style={{
              position: "relative",
              maxWidth: "90vw",
              maxHeight: "85vh",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setLightboxFrame(null)}
              style={{
                position: "absolute",
                top: "-15px",
                right: "-15px",
                background: "#FFFFFF",
                color: "#1C1C1E",
                border: "none",
                borderRadius: "50%",
                width: "32px",
                height: "32px",
                fontWeight: 700,
                fontSize: "1rem",
                cursor: "pointer",
                boxShadow: "0 4px 12px rgba(0,0,0,0.4)",
              }}
            >
              ✕
            </button>
            <img
              src={lightboxFrame.dataUrl}
              alt="Full Resolution Frame Lightbox"
              style={{
                maxWidth: "100%",
                maxHeight: "80vh",
                borderRadius: "12px",
                border: "2px solid #FFFFFF",
                boxShadow: "0 10px 40px rgba(0,0,0,0.5)",
              }}
            />
            <div style={{ color: "#FFFFFF", fontSize: "0.8rem", marginTop: "0.5rem", fontWeight: 600 }}>
              Frame Captured at {lightboxFrame.timestamp}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
