#!/usr/bin/env python3
"""
Update Firebase Firestore Inventory Item Statuses based on Expiration Date.

Calculates status for each item across all inventory collections:
- Past expiration date (days < 0) -> "Expired"
- Expiring in 2 days or less (0 <= days <= 2) -> "Expiring Soon"
- More than 2 days remaining (days > 2) -> "Fresh"
"""

import os
import sys
from datetime import datetime, date

# Add parent dir to sys.path to import app modules
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import storage_manager

def parse_date(date_str):
    if not date_str:
        return None
    date_str = str(date_str).strip()
    # Handle ISO strings like 2024-06-21T00:00:00Z or 2024-06-21
    if "T" in date_str:
        date_str = date_str.split("T")[0]
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(date_str, fmt).date()
        except ValueError:
            pass
    return None

def compute_status(exp_date):
    if not exp_date:
        return "Fresh"
    today = date.today()
    delta_days = (exp_date - today).days
    if delta_days < 0:
        return "Expired"
    elif delta_days <= 2:
        return "Expiring Soon"
    else:
        return "Fresh"

def update_inventory_statuses():
    storage_manager.init_firebase()
    db = storage_manager.db
    if not db:
        print("❌ Error: Could not initialize Firebase Firestore client.")
        return

    collections = ["fridge_inventory", "freezer_inventory", "pantry_inventory", "cabinet_inventory"]
    total_scanned = 0
    total_updated = 0

    print("🔍 Scanning Firestore inventory collections...")
    print(f"📅 Current Date: {date.today().isoformat()}\n")

    for col in collections:
        docs = list(db.collection(col).stream())
        if not docs:
            continue
        print(f"📁 Collection '{col}' ({len(docs)} documents):")
        for doc in docs:
            total_scanned += 1
            data = doc.to_dict() or {}
            item_name = data.get("name") or data.get("item_name") or doc.id
            exp_str = data.get("expiration_date") or data.get("expirationDate") or data.get("expiration")
            current_status = data.get("status")

            exp_date = parse_date(exp_str)
            new_status = compute_status(exp_date)

            # Check if status changed
            if current_status != new_status or not data.get("status"):
                db.collection(col).document(doc.id).update({
                    "status": new_status,
                    "updated_at": datetime.utcnow().isoformat()
                })
                total_updated += 1
                print(f"  ✅ Updated '{item_name}' ({doc.id}): exp={exp_str} | status: '{current_status}' -> '{new_status}'")
            else:
                print(f"  ℹ️  Unchanged '{item_name}' ({doc.id}): exp={exp_str} | status: '{current_status}'")

    print(f"\n🎉 Completed! Total scanned: {total_scanned}, Total updated: {total_updated}")

if __name__ == "__main__":
    update_inventory_statuses()
