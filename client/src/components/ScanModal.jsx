import React, { useState, useEffect, useRef, useCallback } from "react";

const CATEGORIES = ["Dairy", "Produce", "Meat", "Bakery", "Beverages", "Pantry Staples", "Grocery", "Frozen", "Other"];
const LOCATIONS = ["fridge", "freezer", "pantry", "cabinet"];

const BLANK_MANUAL = { name: "", category: "Grocery", quantityNum: 1, unit: "unit", location: "fridge", expirationDate: "" };

// ponytail: Eliminated fake SCAN_SAMPLES mock items. Only real scanned items are queued.

/**
 * ponytail: LiveCameraWindow Component
 * Renders a small live camera window that scans barcodes natively using the browser BarcodeDetector API.
 * Displays a bright green ring and badge ONLY when an actual item barcode is scanned.
 */
function LiveCameraWindow({ scanSuccessRing, onBarcodeDetected }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [hasCameraStream, setHasCameraStream] = useState(false);
  const [streamError, setStreamError] = useState(null);

  // 1. Setup WebCam Stream
  useEffect(() => {
    let activeStream = null;
    setStreamError(null);

    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: "environment", width: { ideal: 640 }, height: { ideal: 480 } } })
        .then((stream) => {
          activeStream = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play().catch(() => {});
            setHasCameraStream(true);
          }
        })
        .catch((err) => {
          console.warn("Camera hardware access warning:", err);
          setStreamError("Camera hardware unavailable — view finder ready.");
          setHasCameraStream(false);
        });
    } else {
      setStreamError("MediaDevices API unavailable.");
    }

    return () => {
      if (activeStream) {
        activeStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // 2. High-speed native BarcodeDetector loop (zero fake sample queuing)
  useEffect(() => {
    let animationFrameId = null;
    let lastScanTime = 0;

    const scanLoop = async (timestamp) => {
      // Run detection every ~200ms for high performance without overloading CPU
      if (timestamp - lastScanTime >= 200) {
        lastScanTime = timestamp;

        if ("BarcodeDetector" in window && videoRef.current && videoRef.current.readyState === 4) {
          try {
            const detector = new window.BarcodeDetector({
              formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "qr_code"],
            });
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes && barcodes.length > 0 && onBarcodeDetected) {
              onBarcodeDetected(barcodes[0].rawValue);
            }
          } catch (e) {
            // Ignored if detection fails on frame
          }
        }
      }
      animationFrameId = requestAnimationFrame(scanLoop);
    };

    animationFrameId = requestAnimationFrame(scanLoop);
    return () => {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
    };
  }, [onBarcodeDetected]);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "210px",
        backgroundColor: "#000000",
        borderRadius: "14px",
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        border: scanSuccessRing ? "3.5px solid #34C759" : "2px solid #007AFF",
        boxShadow: scanSuccessRing
          ? "0 0 0 6px rgba(52, 199, 89, 0.4), 0 0 30px rgba(52, 199, 89, 0.8)"
          : "0 4px 12px rgba(0, 122, 255, 0.25)",
        transition: "all 0.25s ease-in-out",
        marginBottom: "1rem",
      }}
    >
      {/* Canvas element for frame capture */}
      <canvas ref={canvasRef} width={320} height={240} style={{ display: "none" }} />

      {/* HTML5 Live Video Stream Element */}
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

      {/* Fallback Viewfinder Graphics */}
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
          }}
        >
          <div style={{ fontSize: "2.4rem", marginBottom: "0.2rem", filter: "drop-shadow(0 0 8px #007AFF)" }}>
            📹
          </div>
          <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "#60A5FA" }}>
            Live Camera Viewfinder
          </div>
          {streamError && (
            <div style={{ fontSize: "0.7rem", color: "#94A3B8", marginTop: "0.2rem" }}>
              {streamError}
            </div>
          )}
        </div>
      )}

      {/* Viewfinder Target Box Overlay */}
      <div
        style={{
          position: "absolute",
          width: "72%",
          height: "58%",
          border: scanSuccessRing ? "2.5px solid #34C759" : "2px dashed #007AFF",
          borderRadius: "10px",
          boxShadow: scanSuccessRing
            ? "0 0 0 9999px rgba(52, 199, 89, 0.25)"
            : "0 0 0 9999px rgba(0, 0, 0, 0.5)",
          pointerEvents: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transition: "all 0.2s ease-in-out",
        }}
      >
        <div
          style={{
            width: "100%",
            height: "2px",
            backgroundColor: scanSuccessRing ? "#34C759" : "#FF3B30",
            boxShadow: scanSuccessRing ? "0 0 12px #34C759" : "0 0 10px #FF3B30",
          }}
        />
      </div>

      {/* ponytail: Status Overlay Badge — Only display green badge when an actual barcode is successfully scanned */}
      {scanSuccessRing && (
        <div
          style={{
            position: "absolute",
            bottom: "10px",
            left: "50%",
            transform: "translateX(-50%)",
            backgroundColor: "#34C759",
            color: "#FFFFFF",
            padding: "0.3rem 0.85rem",
            borderRadius: "999px",
            fontSize: "0.76rem",
            fontWeight: 700,
            backdropFilter: "blur(4px)",
            boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
            transition: "all 0.2s ease-in-out",
            display: "flex",
            alignItems: "center",
            gap: "0.4rem",
            zIndex: 10,
          }}
        >
          🟢 Barcode Scanned Successfully!
        </div>
      )}
    </div>
  );
}

/**
 * AddItemModal Component
 * Displays camera window for real barcode scanning.
 * Scanned items are queued below the camera window with +/- quantity controls.
 */
export function AddItemModal({ isOpen, onClose, mode = "scan", onAddItem }) {
  const [activeMode, setActiveMode] = useState(mode);
  const [queuedItems, setQueuedItems] = useState([]);
  const [scanSuccessRing, setScanSuccessRing] = useState(false);
  const [manualForm, setManualForm] = useState(BLANK_MANUAL);
  const [manualError, setManualError] = useState("");
  // uploadedFrames: { id, dataUrl, name, status: 'pending'|'identifying'|'done'|'error' }
  const [uploadedFrames, setUploadedFrames] = useState([]);
  const [isIdentifying, setIsIdentifying] = useState(false);

  const lastScanTimestamp = useRef(0);

  // Sync mode prop
  useEffect(() => {
    setActiveMode(mode);
  }, [mode]);

  // ponytail: Trigger real barcode lookup when a physical barcode is scanned by camera
  const handleBarcodeDetected = useCallback(async (barcode) => {
    if (!barcode || Date.now() - lastScanTimestamp.current < 2500) return;
    lastScanTimestamp.current = Date.now();

    try {
      const res = await fetch(`https://world.openfoodfacts.org/api/v0/product/${barcode}.json`);
      const data = await res.json();
      const product = data.product;
      const name = product?.product_name || product?.product_name_en || `Scanned Product (${barcode})`;
      const category = (product?.categories || "Grocery").split(",")[0].trim();

      const newItem = {
        id: "queue-" + Date.now() + "-" + Math.random().toString(36).substring(2, 5),
        name,
        category: CATEGORIES.includes(category) ? category : "Grocery",
        quantityNum: 1,
        unit: "unit",
        barcode,
        location: "fridge",
        expirationDate: new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0],
      };

      setQueuedItems((prev) => [...prev, newItem]);
      setScanSuccessRing(true);
      setTimeout(() => setScanSuccessRing(false), 1500);
    } catch (e) {
      console.warn("Barcode lookup error:", e);
    }
  }, []);

  // Handle photo upload — store frames then auto-identify via Gemini
  const handleImageUpload = (e) => {
    const files = Array.from(e.target.files || []);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (evt) => {
        const frame = {
          id: "upload-" + Date.now() + "-" + Math.random().toString(36).substring(2, 5),
          dataUrl: evt.target.result,
          name: file.name,
          status: "pending",
        };
        setUploadedFrames((prev) => [...prev, frame]);
        // Auto-identify immediately after load
        identifyFrame(frame);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = "";
  };

  // Send a single frame to Gemini for identification and push result to queue
  const identifyFrame = async (frame) => {
    setUploadedFrames((prev) =>
      prev.map((f) => f.id === frame.id ? { ...f, status: "identifying" } : f)
    );
    try {
      const res = await fetch("http://localhost:8000/api/identify-item-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: frame.dataUrl, hint: "" }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const newItem = {
        id: "queue-img-" + Date.now() + "-" + Math.random().toString(36).substring(2, 5),
        name: data.name || "Unknown Item",
        category: CATEGORIES.includes(data.category) ? data.category : "Grocery",
        quantityNum: 1,
        unit: (data.quantity || "1 unit").replace(/^\d+\s*/, "") || "unit",
        location: "fridge",
        expirationDate: new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0],
        sourceImage: frame.dataUrl,
      };
      setQueuedItems((prev) => [...prev, newItem]);
      setUploadedFrames((prev) =>
        prev.map((f) => f.id === frame.id ? { ...f, status: "done" } : f)
      );
    } catch (err) {
      console.error("Item identification failed:", err);
      setUploadedFrames((prev) =>
        prev.map((f) => f.id === frame.id ? { ...f, status: "error" } : f)
      );
    }
  };

  const removeUploadedFrame = (id) => {
    setUploadedFrames((prev) => prev.filter((f) => f.id !== id));
  };

  if (!isOpen) return null;

  // Queue quantity adjustment helpers (+/-)
  const updateQueueQuantity = (id, delta) => {
    setQueuedItems((prev) =>
      prev
        .map((item) => {
          if (item.id === id) {
            const newQty = item.quantityNum + delta;
            return newQty > 0 ? { ...item, quantityNum: newQty } : null;
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  const removeQueueItem = (id) => {
    setQueuedItems((prev) => prev.filter((i) => i.id !== id));
  };

  // Commit all queued items into active inventory
  const handleCommitQueue = () => {
    if (queuedItems.length === 0) return;

    queuedItems.forEach((item) => {
      onAddItem({
        id: "inv-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6),
        name: item.name,
        quantity: `${item.quantityNum} ${item.unit}`,
        category: item.category,
        location: item.location,
        expirationDate: item.expirationDate,
        status: "Fresh",
        isNewIngested: true,
      });
    });

    setQueuedItems([]);
    onClose();
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.5)",
        backdropFilter: "blur(4px)",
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
          borderRadius: "14px",
          width: "100%",
          maxWidth: "460px",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          boxShadow: "0 10px 30px rgba(0,0,0,0.15)",
          color: "#1C1C1E",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid #E5E5EA", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button
              onClick={() => setActiveMode("scan")}
              style={{
                padding: "0.4rem 0.85rem",
                borderRadius: "8px",
                border: "none",
                background: activeMode === "scan" ? "#007AFF" : "#F2F2F7",
                color: activeMode === "scan" ? "#FFFFFF" : "#8E8E93",
                fontWeight: 600,
                fontSize: "0.85rem",
                cursor: "pointer",
              }}
            >
              📸 Scan Barcode
            </button>
            <button
              onClick={() => setActiveMode("manual")}
              style={{
                padding: "0.4rem 0.85rem",
                borderRadius: "8px",
                border: "none",
                background: activeMode === "manual" ? "#007AFF" : "#F2F2F7",
                color: activeMode === "manual" ? "#FFFFFF" : "#8E8E93",
                fontWeight: 600,
                fontSize: "0.85rem",
                cursor: "pointer",
              }}
            >
              📝 Look-Up Mode
            </button>
          </div>

          <button onClick={onClose} style={{ background: "none", border: "none", color: "#8E8E93", fontSize: "1.2rem", cursor: "pointer" }}>
            ✕
          </button>
        </div>

        {/* Modal Content Body */}
        <div style={{ padding: "1.25rem", overflowY: "auto", flex: 1 }}>
          {activeMode === "scan" ? (
            /* 📸 SCAN MODE: Small Live Camera Window */
            <div>
              <LiveCameraWindow
                scanSuccessRing={scanSuccessRing}
                onBarcodeDetected={handleBarcodeDetected}
              />

              {/* 📋 QUEUED ITEMS SECTION BELOW CAMERA WINDOW */}
              <div style={{ borderTop: "1px solid #E5E5EA", paddingTop: "1rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
                  <h4 style={{ fontSize: "0.9rem", fontWeight: 700, color: "#1C1C1E", margin: 0 }}>
                    📋 Queued Items ({queuedItems.length})
                  </h4>
                  <label
                    style={{
                      fontSize: "0.75rem",
                      color: "#007AFF",
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "0.25rem",
                    }}
                  >
                    📤 Upload Photo
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleImageUpload}
                      style={{ display: "none" }}
                    />
                  </label>
                </div>

                {/* Uploaded frames thumbnail row */}
                {uploadedFrames.length > 0 && (
                  <div style={{ display: "flex", gap: "0.5rem", overflowX: "auto", paddingBottom: "0.5rem", marginBottom: "0.75rem" }}>
                    {uploadedFrames.map((frame) => (
                      <div
                        key={frame.id}
                        style={{
                          position: "relative",
                          width: "64px",
                          height: "64px",
                          borderRadius: "8px",
                          overflow: "visible",
                          flexShrink: 0,
                        }}
                      >
                        <div style={{
                          width: "64px",
                          height: "64px",
                          borderRadius: "8px",
                          overflow: "hidden",
                          border: frame.status === "done" ? "2px solid #34C759"
                                : frame.status === "error" ? "2px solid #FF3B30"
                                : "2px solid #007AFF",
                          boxShadow: "0 2px 6px rgba(0,0,0,0.1)",
                        }}>
                          <img
                            src={frame.dataUrl}
                            alt={frame.name}
                            style={{ width: "100%", height: "100%", objectFit: "cover",
                              opacity: frame.status === "identifying" ? 0.5 : 1,
                            }}
                          />
                          {/* Status overlay */}
                          {frame.status === "identifying" && (
                            <div style={{
                              position: "absolute", inset: 0, display: "flex",
                              alignItems: "center", justifyContent: "center",
                              background: "rgba(0,0,0,0.35)", borderRadius: "6px",
                              fontSize: "1.1rem",
                            }}>⏳</div>
                          )}
                          {frame.status === "done" && (
                            <div style={{
                              position: "absolute", bottom: 2, right: 2,
                              background: "#34C759", borderRadius: "50%",
                              width: "16px", height: "16px",
                              display: "flex", alignItems: "center", justifyContent: "center",
                              fontSize: "9px", color: "#fff", fontWeight: "bold",
                            }}>✓</div>
                          )}
                          {frame.status === "error" && (
                            <div style={{
                              position: "absolute", bottom: 2, right: 2,
                              background: "#FF3B30", borderRadius: "50%",
                              width: "16px", height: "16px",
                              display: "flex", alignItems: "center", justifyContent: "center",
                              fontSize: "9px", color: "#fff", fontWeight: "bold",
                            }}>✕</div>
                          )}
                        </div>
                        {/* Remove button */}
                        <button
                          onClick={() => removeUploadedFrame(frame.id)}
                          style={{
                            position: "absolute",
                            top: "-6px",
                            right: "-6px",
                            backgroundColor: "#FF3B30",
                            color: "#FFFFFF",
                            width: "18px",
                            height: "18px",
                            borderRadius: "50%",
                            border: "none",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "10px",
                            fontWeight: "bold",
                            cursor: "pointer",
                            zIndex: 10,
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {queuedItems.length === 0 ? (
                  <div
                    style={{
                      padding: "1.5rem",
                      textAlign: "center",
                      backgroundColor: "#F2F2F7",
                      borderRadius: "10px",
                      color: "#8E8E93",
                      fontSize: "0.8rem",
                    }}
                  >
                    No items queued yet. Point camera at barcode to scan automatically.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                    {queuedItems.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "0.6rem 0.8rem",
                          backgroundColor: "#F2F2F7",
                          borderRadius: "8px",
                          border: "1px solid #E5E5EA",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                          {item.sourceImage && (
                            <img
                              src={item.sourceImage}
                              alt="item"
                              style={{ width: "32px", height: "32px", borderRadius: "5px", objectFit: "cover", border: "1px solid #E5E5EA", flexShrink: 0 }}
                            />
                          )}
                          <div>
                            <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "#1C1C1E" }}>{item.name}</div>
                            <div style={{ fontSize: "0.75rem", color: "#8E8E93" }}>
                              {item.barcode ? `UPC: ${item.barcode}` : "📷 from image"} | {item.category}
                            </div>
                          </div>
                        </div>

                        {/* Quantity controls (+/-) on queued item row */}
                        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                          <div style={{ display: "flex", alignItems: "center", background: "#FFFFFF", borderRadius: "6px", border: "1px solid #E5E5EA" }}>
                            <button
                              onClick={() => updateQueueQuantity(item.id, -1)}
                              style={{ border: "none", background: "none", color: "#1C1C1E", padding: "0.2rem 0.4rem", fontWeight: 700, cursor: "pointer" }}
                            >
                              −
                            </button>
                            <span style={{ fontSize: "0.8rem", fontWeight: 700, padding: "0 0.3rem" }}>
                              {item.quantityNum} {item.unit}
                            </span>
                            <button
                              onClick={() => updateQueueQuantity(item.id, 1)}
                              style={{ border: "none", background: "none", color: "#1C1C1E", padding: "0.2rem 0.4rem", fontWeight: 700, cursor: "pointer" }}
                            >
                              +
                            </button>
                          </div>

                          <button
                            onClick={() => removeQueueItem(item.id)}
                            style={{ border: "none", background: "none", color: "#FF3B30", fontWeight: 700, cursor: "pointer" }}
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* 📝 MANUAL ENTRY MODE — Full form for all required item fields */
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              {/* Item Name */}
              <div>
                <label style={{ fontSize: "0.75rem", color: "#8E8E93", fontWeight: 600, display: "block", marginBottom: "0.2rem" }}>Item Name *</label>
                <input
                  type="text"
                  value={manualForm.name}
                  onChange={(e) => { setManualForm((p) => ({ ...p, name: e.target.value })); setManualError(""); }}
                  placeholder="e.g. Avocado, Whole Milk, Sourdough..."
                  style={{ width: "100%", background: "#F2F2F7", border: "1px solid #E5E5EA", borderRadius: "8px", padding: "0.6rem 0.8rem", color: "#1C1C1E", fontSize: "0.875rem" }}
                />
              </div>

              {/* Category + Location in a 2-col row */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.65rem" }}>
                <div>
                  <label style={{ fontSize: "0.75rem", color: "#8E8E93", fontWeight: 600, display: "block", marginBottom: "0.2rem" }}>Category</label>
                  <select
                    value={manualForm.category}
                    onChange={(e) => setManualForm((p) => ({ ...p, category: e.target.value }))}
                    style={{ width: "100%", background: "#F2F2F7", border: "1px solid #E5E5EA", borderRadius: "8px", padding: "0.55rem 0.6rem", color: "#1C1C1E", fontSize: "0.85rem", cursor: "pointer" }}
                  >
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: "0.75rem", color: "#8E8E93", fontWeight: 600, display: "block", marginBottom: "0.2rem" }}>Location</label>
                  <select
                    value={manualForm.location}
                    onChange={(e) => setManualForm((p) => ({ ...p, location: e.target.value }))}
                    style={{ width: "100%", background: "#F2F2F7", border: "1px solid #E5E5EA", borderRadius: "8px", padding: "0.55rem 0.6rem", color: "#1C1C1E", fontSize: "0.85rem", cursor: "pointer" }}
                  >
                    {LOCATIONS.map((l) => <option key={l} value={l}>{l.charAt(0).toUpperCase() + l.slice(1)}</option>)}
                  </select>
                </div>
              </div>

              {/* Quantity + Unit in a 2-col row */}
              <div style={{ display: "grid", gridTemplateColumns: "2fr 3fr", gap: "0.65rem" }}>
                <div>
                  <label style={{ fontSize: "0.75rem", color: "#8E8E93", fontWeight: 600, display: "block", marginBottom: "0.2rem" }}>Quantity</label>
                  <div style={{ display: "flex", alignItems: "center", background: "#F2F2F7", border: "1px solid #E5E5EA", borderRadius: "8px", overflow: "hidden" }}>
                    <button
                      onClick={() => setManualForm((p) => ({ ...p, quantityNum: Math.max(1, p.quantityNum - 1) }))}
                      style={{ border: "none", background: "none", color: "#007AFF", padding: "0.55rem 0.65rem", fontWeight: 700, fontSize: "1rem", cursor: "pointer" }}
                    >−</button>
                    <span style={{ flex: 1, textAlign: "center", fontSize: "0.9rem", fontWeight: 700, color: "#1C1C1E" }}>{manualForm.quantityNum}</span>
                    <button
                      onClick={() => setManualForm((p) => ({ ...p, quantityNum: p.quantityNum + 1 }))}
                      style={{ border: "none", background: "none", color: "#007AFF", padding: "0.55rem 0.65rem", fontWeight: 700, fontSize: "1rem", cursor: "pointer" }}
                    >+</button>
                  </div>
                </div>
                <div>
                  <label style={{ fontSize: "0.75rem", color: "#8E8E93", fontWeight: 600, display: "block", marginBottom: "0.2rem" }}>Unit</label>
                  <select
                    value={manualForm.unit}
                    onChange={(e) => setManualForm((p) => ({ ...p, unit: e.target.value }))}
                    style={{ width: "100%", background: "#F2F2F7", border: "1px solid #E5E5EA", borderRadius: "8px", padding: "0.55rem 0.6rem", color: "#1C1C1E", fontSize: "0.85rem", cursor: "pointer" }}
                  >
                    {["unit", "pcs", "g", "kg", "ml", "L", "oz", "lb", "bag", "box", "bottle", "can", "jar", "loaf", "container"].map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Expiration Date */}
              <div>
                <label style={{ fontSize: "0.75rem", color: "#8E8E93", fontWeight: 600, display: "block", marginBottom: "0.2rem" }}>Expiration Date (optional)</label>
                <input
                  type="date"
                  value={manualForm.expirationDate}
                  onChange={(e) => setManualForm((p) => ({ ...p, expirationDate: e.target.value }))}
                  style={{ width: "100%", background: "#F2F2F7", border: "1px solid #E5E5EA", borderRadius: "8px", padding: "0.6rem 0.8rem", color: "#1C1C1E", fontSize: "0.875rem" }}
                />
              </div>

              {manualError && (
                <div style={{ fontSize: "0.78rem", color: "#FF3B30", padding: "0.5rem 0.7rem", background: "rgba(255,59,48,0.08)", borderRadius: "6px" }}>
                  {manualError}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer Action Button — adapts per mode */}
        <div style={{ padding: "1rem 1.25rem", borderTop: "1px solid #E5E5EA", backgroundColor: "#FFFFFF" }}>
          {activeMode === "scan" ? (
            <button
              onClick={handleCommitQueue}
              disabled={queuedItems.length === 0}
              style={{
                width: "100%",
                backgroundColor: queuedItems.length > 0 ? "#34C759" : "#E5E5EA",
                color: queuedItems.length > 0 ? "#FFFFFF" : "#8E8E93",
                border: "none", borderRadius: "8px", padding: "0.7rem",
                fontWeight: 700, fontSize: "0.9rem",
                cursor: queuedItems.length > 0 ? "pointer" : "not-allowed",
                boxShadow: queuedItems.length > 0 ? "0 2px 8px rgba(52,199,89,0.3)" : "none",
              }}
            >
              ✓ Add {queuedItems.length} Item{queuedItems.length !== 1 ? "s" : ""} to Inventory
            </button>
          ) : (
            <button
              onClick={() => {
                if (!manualForm.name.trim()) { setManualError("Item name is required."); return; }
                const days = manualForm.expirationDate
                  ? Math.ceil((new Date(manualForm.expirationDate) - new Date()) / (1000 * 60 * 60 * 24))
                  : null;
                const status = days === null ? "Fresh" : days < 0 ? "Spoiled" : days <= 2 ? "Expiring Soon" : "Fresh";
                onAddItem({
                  id: "inv-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6),
                  name: manualForm.name.trim(),
                  quantity: `${manualForm.quantityNum} ${manualForm.unit}`,
                  category: manualForm.category,
                  location: manualForm.location,
                  expirationDate: manualForm.expirationDate || null,
                  status,
                  isNewIngested: true,
                });
                setManualForm(BLANK_MANUAL);
                setManualError("");
                onClose();
              }}
              style={{
                width: "100%", backgroundColor: "#007AFF", color: "#FFFFFF",
                border: "none", borderRadius: "8px", padding: "0.7rem",
                fontWeight: 700, fontSize: "0.9rem", cursor: "pointer",
                boxShadow: "0 2px 8px rgba(0,122,255,0.25)",
              }}
            >
              📝 Add to Inventory
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default AddItemModal;
