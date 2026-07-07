import datetime
import os
import uuid
from typing import Any

import firebase_admin
from firebase_admin import credentials, firestore, storage
from google.adk.tools.base_tool import BaseTool
from google.adk.tools.tool_context import ToolContext
from google.genai import types
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    Integer,
    String,
    UniqueConstraint,
    create_engine,
)
from sqlalchemy.orm import declarative_base, sessionmaker

# ---------------------------------------------------------------------------
# Firestore & Firebase Storage Configuration
# ---------------------------------------------------------------------------

# ponytail: Dynamically resolve paths relative to root for flexibility.
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CREDENTIALS_PATH = os.environ.get(
    "FIREBASE_CREDENTIALS",
    os.path.join(BASE_DIR, "kaggle-pantrycheck-500513-f511960845a2.json"),
)

if os.path.exists(CREDENTIALS_PATH):
    os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = CREDENTIALS_PATH

db = None
bucket = None


def init_firebase():
    """Initializes Firebase Admin SDK if not already done."""
    global db, bucket
    bucket_name = os.environ.get(
        "FIREBASE_STORAGE_BUCKET", "kaggle-pantrycheck-500513.firebasestorage.app"
    )

    if not os.path.exists(CREDENTIALS_PATH):
        print(f"Warning: Firebase credential file not found at {CREDENTIALS_PATH}")
        return

    if not firebase_admin._apps:
        cred = credentials.Certificate(CREDENTIALS_PATH)
        firebase_admin.initialize_app(cred, {"storageBucket": bucket_name})

    if db is None:
        db = firestore.client()

    bucket = storage.bucket(bucket_name)


# ---------------------------------------------------------------------------
# Chat History & Logs (Firestore - Hierarchical/Document structure)
# ---------------------------------------------------------------------------


def save_chat_session(session_id: str, messages: list):
    """Saves multi-turn LLM chat history/logs to Firestore."""
    init_firebase()
    if not db:
        return
    # ponytail: Keep simple structure - save under 'chat_sessions' collection
    db.collection("chat_sessions").document(session_id).set(
        {"messages": messages, "updated_at": firestore.SERVER_TIMESTAMP}, merge=True
    )


def get_chat_session(session_id: str) -> list:
    """Retrieves chat history/logs from Firestore."""
    init_firebase()
    if not db:
        return []
    doc = db.collection("chat_sessions").document(session_id).get()
    return doc.to_dict().get("messages", []) if doc.exists else []


def get_user_context(user_id: str) -> dict:
    """Retrieves user profile and last 10 chat messages from Firestore."""
    init_firebase()
    if not db:
        return {"profile": {"name": "User", "allergies": []}, "chat_history": []}

    # 1. Fetch Profile
    user_ref = db.collection("users").document(user_id)
    profile_doc = user_ref.get()
    profile = (
        profile_doc.to_dict()
        if profile_doc.exists
        else {"name": "User", "allergies": []}
    )

    # 2. Fetch last 10 chat messages
    chats_ref = user_ref.collection("chats")
    recent_chats = (
        chats_ref.order_by("timestamp", direction=firestore.Query.DESCENDING)
        .limit(10)
        .stream()
    )

    chat_history = [chat.to_dict() for chat in recent_chats]

    return {
        "profile": profile,
        "chat_history": chat_history,
    }


def save_user_chat(user_id: str, message_data: dict):
    """Appends a new message to the user's chat history collection."""
    init_firebase()
    if not db:
        return

    # Ensure timestamp is included
    if "timestamp" not in message_data:
        message_data["timestamp"] = firestore.SERVER_TIMESTAMP

    db.collection("users").document(user_id).collection("chats").add(message_data)


def save_user_profile(user_id: str, profile_data: dict):
    """Saves or updates user profile metadata (name, allergies, preferences) in Firestore."""
    init_firebase()
    if not db:
        return
    db.collection("users").document(user_id).set(profile_data, merge=True)




# ---------------------------------------------------------------------------
# Dynamic Inventory (Firestore - Multi-location matrix)
# ---------------------------------------------------------------------------


def get_collection_name(location: str | None = None) -> str:
    """Normalizes location string into a clean Firestore collection name (e.g. cabinet -> cabinet_inventory)."""
    if not location or not str(location).strip():
        return "fridge_inventory"
    clean = str(location).lower().strip().replace(" ", "_")
    if clean.endswith("_inventory"):
        return clean
    return f"{clean}_inventory"


def delete_inventory_item(item_id: str, location: str = "fridge"):
    """Deletes an inventory item document from specified location collection in Firestore."""
    init_firebase()
    if not db:
        return
    col_name = get_collection_name(location)
    db.collection(col_name).document(item_id).delete()


def compute_item_status(exp_str: str | None, fallback: str = "Fresh") -> str:
    """Calculates status ('Expired', 'Expiring Soon', 'Fresh') from expiration date string relative to current date."""
    if not exp_str or not str(exp_str).strip():
        return fallback
    clean_str = str(exp_str).strip().split("T")[0]
    today = datetime.date.today()
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y", "%Y/%m/%d"):
        try:
            exp_date = datetime.datetime.strptime(clean_str, fmt).date()
            delta_days = (exp_date - today).days
            if delta_days < 0:
                return "Expired"
            elif delta_days <= 2:
                return "Expiring Soon"
            else:
                return "Fresh"
        except ValueError:
            pass
    return fallback


def save_inventory_item(item_id: str, metadata: dict, location: str = "fridge"):
    """Saves/updates inventory item in specified Firestore location collection.
    If quantity <= 0, deletes the document from the collection instead.
    """
    init_firebase()
    if not db:
        return
    col_name = get_collection_name(location or metadata.get("location", "fridge"))

    # Check if quantity is <= 0 and delete document if so
    qty = metadata.get("current_quantity")
    if qty is None:
        qty = metadata.get("quantity")

    if qty is not None:
        try:
            if float(qty) <= 0:
                delete_inventory_item(item_id, location=col_name)
                return
        except (ValueError, TypeError):
            pass

    metadata["location"] = location.lower().strip() if location else "fridge"
    exp_date = metadata.get("expiration_date") or metadata.get("expirationDate")
    metadata["status"] = compute_item_status(exp_date, metadata.get("status", "Fresh"))
    db.collection(col_name).document(item_id).set(metadata, merge=True)



def get_inventory_item(item_id: str, location: str = "fridge") -> dict:
    """Gets inventory item metadata from specified location collection in Firestore."""
    init_firebase()
    if not db:
        return {}
    col_name = get_collection_name(location)
    doc = db.collection(col_name).document(item_id).get()
    if not doc.exists:
        return {}
    data = doc.to_dict()
    exp_date = data.get("expiration_date") or data.get("expirationDate")
    data["status"] = compute_item_status(exp_date, data.get("status", "Fresh"))
    return data


def list_inventory(location: str = "fridge") -> list:
    """Lists all items in specified inventory location with computed expiration status."""
    init_firebase()
    if not db:
        return []
    col_name = get_collection_name(location)
    docs = db.collection(col_name).stream()
    items = []
    for doc in docs:
        data = doc.to_dict() or {}
        exp_date = data.get("expiration_date") or data.get("expirationDate")
        data["status"] = compute_item_status(exp_date, data.get("status", "Fresh"))
        items.append({"id": doc.id, **data})
    return items


# ---------------------------------------------------------------------------
# Timeline / History Collection (Firestore - Section 10 & 19 Gap Fix)
# ---------------------------------------------------------------------------


def log_timeline_item(item_id: str, item_data: dict, status: str = "Finished"):
    """Logs finished or spoiled items to the 'timeline' collection for history and undo capability."""
    init_firebase()
    if not db:
        return
    # ponytail: Store timestamped history entry
    entry = {
        "original_id": item_id,
        "item_name": item_data.get("name") or item_data.get("item_name") or item_id,
        "location": item_data.get("location", "fridge"),
        "quantity": item_data.get("current_quantity") or item_data.get("quantity") or "1 unit",
        "status": status,  # "Finished" | "Spoiled"
        "expirationDate": item_data.get("expiration_date") or item_data.get("expirationDate") or "",
        "logged_at": datetime.datetime.utcnow().isoformat(),
    }
    db.collection("timeline").document(item_id).set(entry, merge=True)


def list_timeline_items() -> list:
    """Lists historical items from the 'timeline' collection."""
    init_firebase()
    if not db:
        return []
    docs = db.collection("timeline").order_by("logged_at", direction=firestore.Query.DESCENDING).stream()
    return [{"id": doc.id, **doc.to_dict()} for doc in docs]


def undo_timeline_item(item_id: str) -> dict:
    """Undoes a 'Finished' or 'Spoiled' item action, moving it back from timeline into active inventory."""
    init_firebase()
    if not db:
        return {"success": False, "error": "Firebase not initialized"}
    
    timeline_ref = db.collection("timeline").document(item_id)
    doc = timeline_ref.get()
    if not doc.exists:
        return {"success": False, "error": "Item not found in timeline"}

    data = doc.to_dict()
    location = data.get("location", "fridge")
    item_name = data.get("item_name", "Item")

    # Restore to active inventory
    metadata = {
        "name": item_name,
        "item_name": item_name,
        "current_quantity": data.get("quantity", "1 unit"),
        "location": location,
        "expiration_date": data.get("expirationDate", ""),
        "status": "Fresh",
    }
    save_inventory_item(item_id, metadata, location=location)

    # Delete from timeline
    timeline_ref.delete()
    return {"success": True, "restored_item": metadata}



# ---------------------------------------------------------------------------
# Product & Homemade Food Images (Firebase Storage - Blob)
# ---------------------------------------------------------------------------


def upload_image(file_data_or_path, destination_name: str, content_type: str = "image/jpeg") -> str:
    """
    Uploads raw image binary/file to Firebase Storage (Blob)
    and returns a public or signed download URL.
    """
    init_firebase()
    if not bucket:
        return ""

    blob = bucket.blob(destination_name)

    # ponytail: Handle both file path and bytes/binary input dynamically in one flow
    if isinstance(file_data_or_path, str) and os.path.exists(file_data_or_path):
        blob.upload_from_filename(file_data_or_path)
    elif isinstance(file_data_or_path, (bytes, bytearray)):
        blob.upload_from_string(file_data_or_path, content_type=content_type)
    else:
        # Assume it's a file-like object
        blob.upload_from_file(file_data_or_path, content_type=content_type)

    try:
        blob.make_public()
        return blob.public_url
    except Exception:
        # Fallback to signed URL if public access is restricted (lasts 7 days)
        return blob.generate_signed_url(expiration=datetime.timedelta(days=7))


def extract_and_upload_image(
    image_path: str = None,
    tool_context: ToolContext = None,
    folder: str = "food_images",
) -> str:
    """
    Extracts an image from a local file path or from user-uploaded attachments inside ToolContext,
    uploads it to Firebase Storage, and returns the resulting URL.
    """
    # 1. Direct local file path
    if image_path and isinstance(image_path, str) and os.path.exists(image_path):
        filename = f"{folder}/{uuid.uuid4()}_{os.path.basename(image_path)}"
        return upload_image(image_path, filename)

    if not tool_context:
        return ""

    parts_to_check = []
    # 2. Collect parts from user_content
    if hasattr(tool_context, "user_content") and tool_context.user_content and hasattr(tool_context.user_content, "parts"):
        parts_to_check.extend(tool_context.user_content.parts or [])

    # 3. Collect parts from session events if user_content had no inline_data
    if hasattr(tool_context, "session") and tool_context.session and hasattr(tool_context.session, "events"):
        for event in reversed(tool_context.session.events or []):
            if hasattr(event, "content") and event.content and hasattr(event.content, "parts"):
                parts_to_check.extend(event.content.parts or [])

    # 4. Process parts for inline_data, file_data, or file path strings
    for part in parts_to_check:
        # Inline binary bytes (e.g. uploaded via UI or API)
        if hasattr(part, "inline_data") and part.inline_data and hasattr(part.inline_data, "data") and part.inline_data.data:
            mime_type = getattr(part.inline_data, "mime_type", "image/jpeg") or "image/jpeg"
            ext = ".png" if "png" in mime_type else (".webp" if "webp" in mime_type else ".jpg")
            filename = f"{folder}/{uuid.uuid4()}{ext}"
            return upload_image(part.inline_data.data, filename, content_type=mime_type)

        # FileData reference
        if hasattr(part, "file_data") and part.file_data and hasattr(part.file_data, "file_uri"):
            uri = part.file_data.file_uri
            if uri and os.path.exists(uri):
                filename = f"{folder}/{uuid.uuid4()}_{os.path.basename(uri)}"
                return upload_image(uri, filename)

        # String path inside part.text
        if hasattr(part, "text") and part.text and isinstance(part.text, str):
            text = part.text.strip()
            if os.path.exists(text) and text.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
                filename = f"{folder}/{uuid.uuid4()}_{os.path.basename(text)}"
                return upload_image(text, filename)

    return ""



# ---------------------------------------------------------------------------
# Shopping Lists & Price Diffing (SQLite via SQLAlchemy - Relational Arithmetic)
# ---------------------------------------------------------------------------

DB_PATH = os.environ.get("SQLITE_DB_PATH", os.path.join(BASE_DIR, "pantry.db"))

engine = create_engine(f"sqlite:///{DB_PATH}")
Session = sessionmaker(bind=engine)
Base = declarative_base()


class ShoppingItem(Base):
    __tablename__ = "shopping_list"
    id = Column(Integer, primary_key=True)
    item_name = Column(String, nullable=False)
    quantity = Column(Integer, default=1)
    store_preference = Column(String)
    purchased = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)


class ProductPrice(Base):
    __tablename__ = "product_prices"
    id = Column(Integer, primary_key=True)
    barcode = Column(String, nullable=False)
    product_name = Column(String)
    store_name = Column(String, nullable=False)
    price = Column(Float, nullable=False)
    updated_at = Column(
        DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow
    )

    # Unique constraint so we can easily upsert or compare
    __table_args__ = (
        UniqueConstraint("barcode", "store_name", name="_barcode_store_uc"),
    )


def init_db():
    """Initializes SQLite schema for Shopping Lists & Price Diffing."""
    Base.metadata.create_all(engine)


# Shopping list helpers
def add_shopping_item(
    item_name: str, quantity: int = 1, store_preference: str | None = None
):
    init_db()
    session = Session()
    try:
        item = ShoppingItem(
            item_name=item_name, quantity=quantity, store_preference=store_preference
        )
        session.add(item)
        session.commit()
    finally:
        session.close()


def list_shopping_items(only_pending: bool = True) -> list:
    init_db()
    session = Session()
    try:
        query = session.query(ShoppingItem)
        if only_pending:
            query = query.filter(ShoppingItem.purchased.is_(False))
        return [
            {
                "id": item.id,
                "item_name": item.item_name,
                "quantity": item.quantity,
                "store_preference": item.store_preference,
                "purchased": item.purchased,
                "created_at": item.created_at,
            }
            for item in query.all()
        ]
    finally:
        session.close()


# Price diffing/tracking helpers
def record_price(barcode: str, product_name: str, store_name: str, price: float):
    init_db()
    session = Session()
    try:
        # ponytail: Simple upsert - find existing or create new
        item = (
            session.query(ProductPrice)
            .filter_by(barcode=barcode, store_name=store_name)
            .first()
        )
        if item:
            item.price = price
            item.product_name = product_name
        else:
            item = ProductPrice(
                barcode=barcode,
                product_name=product_name,
                store_name=store_name,
                price=price,
            )
            session.add(item)
        session.commit()
    finally:
        session.close()


def get_price_diffs(barcode: str) -> list:
    """Returns price comparisons for a specific product across different stores (cheapest first)."""
    init_db()
    session = Session()
    try:
        items = (
            session.query(ProductPrice)
            .filter_by(barcode=barcode)
            .order_by(ProductPrice.price.asc())
            .all()
        )
        return [
            {
                "store_name": item.store_name,
                "price": item.price,
                "product_name": item.product_name,
                "updated_at": item.updated_at,
            }
            for item in items
        ]
    finally:
        session.close()


# ---------------------------------------------------------------------------
# ADK Tool for saving food inventory
# ---------------------------------------------------------------------------


class SaveFoodToInventoryTool(BaseTool):
    """Tool to save a food item to the pantry inventory."""

    def __init__(self):
        super().__init__(
            name="save_food_to_inventory",
            description="Saves a food item to the Firestore pantry inventory (fridge, cabinet, freezer, pantry, etc.) and uploads its image. Inputs: item_name, location (e.g., 'cabinet', 'fridge', 'freezer', 'pantry'), expiration_date (YYYY-MM-DD), allergy (e.g., 'none', 'gluten'), extra_notes, and optional image_path.",
        )

    def _get_declaration(self) -> types.FunctionDeclaration:
        return types.FunctionDeclaration(
            name=self.name,
            description=self.description,
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "item_name": types.Schema(
                        type=types.Type.STRING, description="Name of the food item"
                    ),
                    "location": types.Schema(
                        type=types.Type.STRING,
                        description="Inventory location (e.g., 'cabinet', 'fridge', 'freezer', 'pantry'). Default is 'fridge'.",
                    ),
                    "expiration_date": types.Schema(
                        type=types.Type.STRING,
                        description="Expiration date in YYYY-MM-DD format",
                    ),
                    "allergy": types.Schema(
                        type=types.Type.STRING,
                        description="Documented allergy info or 'none'",
                    ),
                    "extra_notes": types.Schema(
                        type=types.Type.STRING,
                        description="Extra notes or volume details",
                    ),
                    "image_path": types.Schema(
                        type=types.Type.STRING,
                        description="Optional local file path of the food image to upload",
                    ),
                },
                required=["item_name"],
            ),
        )

    async def run_async(
        self, *, args: dict[str, Any], tool_context: ToolContext
    ) -> Any:
        item_name = args["item_name"]
        location = args.get("location", "fridge")
        expiration_date = args.get("expiration_date", "")
        allergy = args.get("allergy", "none")
        extra_notes = args.get("extra_notes", "")
        image_path = args.get("image_path", "")

        image_url = extract_and_upload_image(
            image_path=image_path,
            tool_context=tool_context,
            folder="receipt_and_food_images"
        )

        item_id = str(uuid.uuid4())
        metadata = {
            "name": item_name,
            "location": location,
            "expiration_date": expiration_date,
            "allergy": allergy,
            "extra_notes": extra_notes,
            "image_url": image_url,
            "created_at": datetime.datetime.utcnow().isoformat(),
        }

        save_inventory_item(item_id, metadata, location=location)
        return {"status": "success", "item_id": item_id, "saved_data": metadata}
