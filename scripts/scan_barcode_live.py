#!/usr/bin/env python3
"""
Python Live Barcode Camera Scanner Script (Pantry Check)
Captures live frames from webcam, decodes EAN-13/UPC-A barcodes using OpenCV/pyzbar,
queries Open Food Facts for product identification, and posts to the AG-UI / ADK backend.

Usage:
    python scripts/scan_barcode_live.py [--camera-id 0]
"""

import argparse
import json
import time
import urllib.request
import urllib.parse

# ponytail: Handle optional cv2 dependency gracefully
try:
    import cv2
    HAS_OPENCV = True
except ImportError:
    HAS_OPENCV = False

try:
    from pyzbar import pyzbar
    HAS_PYZBAR = True
except ImportError:
    HAS_PYZBAR = False


def fetch_openfoodfacts_product(barcode: str) -> dict:
    """Fetch product details from Open Food Facts API for decoded barcode."""
    url = f"https://world.openfoodfacts.org/api/v0/product/{barcode}.json"
    headers = {"User-Agent": "PantryCheckAgenticSystem/2.0"}
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode())
            if data.get("status") == 1:
                product = data.get("product", {})
                return {
                    "barcode": barcode,
                    "name": product.get("product_name") or product.get("product_name_en") or f"Product {barcode}",
                    "brand": product.get("brands", "Generic"),
                    "category": (product.get("categories_tags") or ["Dairy"])[0].replace("en:", "").capitalize(),
                    "quantity": product.get("quantity", "1 unit"),
                }
    except Exception as e:
        print(f"OFF lookup error for barcode {barcode}: {e}")
    return {"barcode": barcode, "name": f"Scanned Barcode {barcode}", "brand": "Generic", "category": "General", "quantity": "1 unit"}


def send_to_backend(product_data: dict, backend_url: str = "http://localhost:8000"):
    """Posts scanned product data to the Python AG-UI / ADK agent backend."""
    url = f"{backend_url}/"
    payload = json.dumps({
        "message": f"Ingest item from barcode scanner: {product_data['name']} (Barcode: {product_data['barcode']})",
        "user_id": "default_user",
    }).encode("utf-8")

    req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            print(f"Backend Response ({resp.status}): {resp.read().decode()[:150]}")
    except Exception as e:
        print(f"Backend post failed: {e}")


def main():
    parser = argparse.ArgumentParser(description="Live Barcode Scanner")
    parser.add_argument("--camera-id", type=int, default=0, help="Webcam device ID (default 0)")
    parser.add_argument("--backend-url", type=str, default="http://localhost:8000", help="Agent backend URL")
    args = parser.parse_args()

    if not HAS_OPENCV:
        print("Error: opencv-python is required for python camera scanner. Install via: pip install opencv-python")
        return

    print(f"Starting Live Barcode Camera Scanner (Camera ID: {args.camera-id}). Press 'q' to quit.")
    cap = cv2.VideoCapture(args.camera_id)
    scanned_barcodes = set()

    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            print("Failed to grab camera frame")
            break

        # Decode barcodes in current frame
        if HAS_PYZBAR:
            barcodes = pyzbar.decode(frame)
            for b in barcodes:
                barcode_data = b.data.decode("utf-8")
                (x, y, w, h) = b.rect
                cv2.rectangle(frame, (x, y), (x + w, y + h), (0, 255, 0), 2)
                cv2.putText(frame, barcode_data, (x, y - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 255, 0), 2)

                if barcode_data not in scanned_barcodes:
                    print(f"\n⚡ Barcode Detected: {barcode_data}")
                    scanned_barcodes.add(barcode_data)
                    product_info = fetch_openfoodfacts_product(barcode_data)
                    print(f"Identified: {product_info['name']} ({product_info['category']})")
                    send_to_backend(product_info, backend_url=args.backend_url)

        # Draw central viewfinder rectangle overlay
        h_f, w_f, _ = frame.shape
        cv2.rectangle(frame, (w_f // 4, h_f // 4), (3 * w_f // 4, 3 * h_f // 4), (255, 122, 0), 2)
        cv2.putText(frame, "Pantry Check Barcode Scanner - Aim Barcode Here", (20, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)

        cv2.imshow("Pantry Check Live Barcode Scanner", frame)
        if cv2.waitKey(1) & 0FF == ord("q"):
            break

    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
