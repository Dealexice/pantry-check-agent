import datetime
import json
import os
import time
from typing import Any

from firebase_admin import firestore
from google.adk.agents import LlmAgent
from google.adk.apps import App
from google.adk.tools import FunctionTool
from google.adk.tools.google_search_tool import GoogleSearchTool
from google.adk.tools.mcp_tool.mcp_session_manager import (
    StdioServerParameters,
    StreamableHTTPConnectionParams,
)
from google.adk.tools.mcp_tool.mcp_toolset import McpToolset
from google.adk.tools.tool_context import ToolContext

from app.storage_manager import (
    SaveFoodToInventoryTool,
    add_shopping_item,
    extract_and_upload_image,
    get_collection_name,
    get_price_diffs,
    get_user_context,
    init_firebase,
    list_inventory,
    list_shopping_items,
    record_price,
    save_inventory_item,
    save_user_chat,
    save_user_profile,
    upload_image,
)

# Model name constant — single place to change the model for all agents
MODEL = "gemini-2.5-flash"


def tool(func):
    """Decorator to wrap a function into an ADK FunctionTool."""
    return FunctionTool(func)


# ---------------------------------------------------------------------------
# MCP Toolsets (module-level singletons — avoids repeated import-time calls)
# ---------------------------------------------------------------------------

_off_mcp = McpToolset(
    connection_params=StdioServerParameters(
        command="npx",
        args=["-y", "@cyanheads/openfoodfacts-mcp-server"],
        env={
            "OFF_USER_AGENT": os.environ.get(
                "OFF_USER_AGENT", "PantryCheckAgenticSystem/2.0"
            ),
            "PATH": os.environ.get("PATH", ""),
        },
    ),
)

maps_mcp_toolset = McpToolset(
    connection_params=StreamableHTTPConnectionParams(
        url="https://mapstools.googleapis.com/mcp",
        headers={"X-Goog-Api-Key": os.environ.get("MAPS_API_KEY", "")},
    )
)

calendar_mcp_toolset = McpToolset(
    connection_params=StdioServerParameters(
        command="node",
        args=[
            "/Users/phamngoctu/kaggle/Kaggle-pantrycheckcapstone/my_agent/google-calendar-mcp/build/index.js"
        ],
        env={
            **os.environ,
            "GOOGLE_OAUTH_CREDENTIALS": os.environ.get(
                "GOOGLE_OAUTH_CREDENTIALS",
                "/Users/phamngoctu/Downloads/gcp-oauth.keys.json",
            ),
            "GOOGLE_CALENDAR_MCP_TOKEN_PATH": os.environ.get(
                "GOOGLE_CALENDAR_MCP_TOKEN_PATH",
                "/Users/phamngoctu/.config/google-calendar-mcp/tokens.json",
            ),
        },
    )
)

# ---------------------------------------------------------------------------
# Core Atomic Tools & Storage Manager Hooks (Lesson 09 & Storage Binding)
# ---------------------------------------------------------------------------


@tool
def modify_pantry_balance(
    item_name: str,
    quantity: int,
    location: str = "fridge",
    image_path: str = None,
    extra_notes: str = None,
    tool_context: ToolContext = None,
) -> str:
    """Call this tool whenever the user explicitly requests to add, modify,
    or log food quantities inside their household inventory matrix (e.g. cabinet, fridge, freezer, pantry),
    optionally including location, image (local path or attached upload), and extra notes about the item.
    Note: If quantity <= 0, the item document is automatically deleted and removed from Firestore.
    """
    init_firebase()
    db = firestore.client()

    col_name = get_collection_name(location)

    # Automatic Document Removal when Quantity <= 0 (e.g., items rotten, consumed, or removed)
    if quantity <= 0:
        deleted_count = 0

        # 1. Direct doc reference in specified collection
        doc_ref = db.collection(col_name).document(item_name.lower())
        if doc_ref.get().exists:
            doc_ref.delete()
            deleted_count += 1

        # 2. Search across all inventory collections for matching items by ID or item_name field
        all_cols = ["fridge_inventory", "cabinet_inventory", "freezer_inventory", "pantry_inventory"]
        if col_name not in all_cols:
            all_cols.append(col_name)

        for col in all_cols:
            # Check direct ID lookup
            d_ref = db.collection(col).document(item_name.lower())
            if d_ref.get().exists:
                d_ref.delete()
                deleted_count += 1

            # Stream search for name matching item_name
            try:
                docs = db.collection(col).stream()
                for d in docs:
                    d_data = d.to_dict() or {}
                    d_name = (d_data.get("item_name") or d_data.get("name") or "").lower()
                    if d_name == item_name.lower() or d.id.lower() == item_name.lower():
                        d.reference.delete()
                        deleted_count += 1
            except Exception:
                pass

        loc_display = location.capitalize() if location else "Fridge"
        return f"Quantity for '{item_name}' is {quantity} (<= 0). Document '{item_name.lower()}' has been completely removed from {loc_display} inventory."

    # Otherwise quantity > 0: set/update inventory document
    doc_ref = db.collection(col_name).document(item_name.lower())

    # Extract and upload image from image_path or tool_context (attached image)
    image_url = extract_and_upload_image(
        image_path=image_path,
        tool_context=tool_context,
        folder=f"{col_name}_images",
    )

    # Build update dataset cleanly
    data = {
        "item_name": item_name,
        "current_quantity": quantity,
        "location": location.lower().strip() if location else "fridge",
        "last_updated": firestore.SERVER_TIMESTAMP,
    }
    if image_url:
        data["image_url"] = image_url
    if extra_notes:
        data["extra_notes"] = extra_notes

    # Update or insert item structures cleanly
    doc_ref.set(data, merge=True)

    loc_display = location.capitalize() if location else "Fridge"
    msg = f"Successfully committed {quantity} x {item_name} to {loc_display} inventory ({col_name})."
    if image_url:
        msg += f" (Uploaded image: {image_url})"
    return msg



def _serialize_firestore_payload(data: Any) -> Any:
    """Recursively converts Firestore data structures containing Timestamps / datetime objects
    into ISO 8601 strings to ensure payload compatibility and prevent LLM crashes in ADK 2.0.
    """
    if isinstance(data, (datetime.datetime, datetime.date)):
        return data.isoformat()
    if isinstance(data, dict):
        return {k: _serialize_firestore_payload(v) for k, v in data.items()}
    if isinstance(data, list):
        return [_serialize_firestore_payload(item) for item in data]
    if hasattr(data, "isoformat") and callable(getattr(data, "isoformat")):
        return data.isoformat()
    return data


@tool
def check_inventory_item_details(item_name: str) -> dict:
    """Retrieves item details from the 'fridge_inventory' collection using a dual-path search strategy."""
    if not item_name or not item_name.strip():
        return {"error": "Invalid item name provided", "found": False}

    init_firebase()
    db = firestore.client()
    collection_ref = db.collection("fridge_inventory")

    query_raw = item_name.strip()
    query_clean = query_raw.lower()

    for candidate_id in [query_raw, query_clean]:
        doc_ref = collection_ref.document(candidate_id)
        doc = doc_ref.get()
        if doc.exists:
            data = doc.to_dict() or {}
            data["document_id"] = doc.id
            name_val = data.get("name") or data.get("item_name") or doc.id
            data["name"] = name_val
            data["item_name"] = name_val
            return _serialize_firestore_payload(data)

    matching_docs = []
    for field_name in ["name", "item_name", "barcode", "code", "allergy"]:
        for target_val in [query_raw, query_clean]:
            try:
                results = collection_ref.where(field_name, "==", target_val).stream()
                for doc in results:
                    if doc.id not in [d.id for d in matching_docs]:
                        matching_docs.append(doc)
            except Exception:
                pass

    if not matching_docs:
        all_docs = collection_ref.stream()
        for doc in all_docs:
            data = doc.to_dict() or {}
            searchable_text = [
                str(data.get("name", "")),
                str(data.get("item_name", "")),
                str(data.get("barcode", "")),
                str(data.get("code", "")),
                str(data.get("allergy", "")),
                str(doc.id),
            ]
            if any(query_clean in field.lower() for field in searchable_text if field):
                matching_docs.append(doc)

    if matching_docs:
        best_doc = matching_docs[0]
        data = best_doc.to_dict() or {}
        data["document_id"] = best_doc.id
        name_val = data.get("name") or data.get("item_name") or best_doc.id
        data["name"] = name_val
        data["item_name"] = name_val
        return _serialize_firestore_payload(data)

    return {"error": f"Item '{item_name}' not found in fridge_inventory", "found": False}


@tool
def query_pantry_item(item_name: str, location: str = None) -> str:
    """Call this tool whenever the user asks about a specific item in the inventory (cabinet, fridge, freezer, pantry, etc.)
    to retrieve its quantity, location, image, and any associated extra notes.
    """
    init_firebase()
    db = firestore.client()

    collections_to_search = []
    if location and location.strip().lower() != "all":
        collections_to_search.append(get_collection_name(location))
    else:
        collections_to_search = [
            "cabinet_inventory",
            "fridge_inventory",
            "freezer_inventory",
            "pantry_inventory",
        ]

    query_clean = item_name.strip().lower()

    for col in collections_to_search:
        doc = db.collection(col).document(query_clean).get()
        if doc.exists:
            data = doc.to_dict() or {}
            display_name = data.get("name") or data.get("item_name") or doc.id
            loc_str = data.get("location", col.replace("_inventory", ""))
            response = f"Details for {display_name} (Location: {loc_str.capitalize()}):\n"
            response += f"- Quantity: {data.get('current_quantity')}\n"
            if data.get("image_url"):
                response += f"- Image: {data.get('image_url')}\n"
            if data.get("extra_notes"):
                response += f"- Notes: {data.get('extra_notes')}\n"
            return response

        docs = db.collection(col).stream()
        for doc in docs:
            data = doc.to_dict() or {}
            name_val = str(data.get("name") or data.get("item_name") or "")
            barcode_val = str(data.get("barcode") or data.get("code") or "")
            if (
                query_clean == name_val.lower()
                or query_clean == barcode_val.lower()
                or query_clean == doc.id.lower()
                or query_clean in name_val.lower()
            ):
                loc_str = data.get("location", col.replace("_inventory", ""))
                response = f"Details for {name_val} (Location: {loc_str.capitalize()}):\n"
                response += f"- Quantity: {data.get('current_quantity')}\n"
                if data.get("image_url"):
                    response += f"- Image: {data.get('image_url')}\n"
                if data.get("extra_notes"):
                    response += f"- Notes: {data.get('extra_notes')}\n"
                return response

    return f"Item '{item_name}' was not found in the inventory."


@tool
def list_pantry_inventory(location: str = None) -> str:
    """Call this tool when the user asks to see items in a specific location (e.g. cabinet, fridge, freezer, pantry)
    or across all inventory locations.
    """
    init_firebase()
    db = firestore.client()

    if location and location.strip().lower() != "all":
        col = get_collection_name(location)
        collections_to_list = [(col, location.capitalize())]
    else:
        collections_to_list = [
            ("cabinet_inventory", "Cabinet"),
            ("fridge_inventory", "Fridge"),
            ("freezer_inventory", "Freezer"),
            ("pantry_inventory", "Pantry"),
        ]

    all_output = []
    for col, name in collections_to_list:
        docs = list(db.collection(col).stream())
        if docs:
            all_output.append(f"--- {name} Inventory ---")
            for doc in docs:
                data = doc.to_dict() or {}
                display_name = data.get("item_name") or data.get("name") or doc.id
                item_str = f"- {display_name}: {data.get('current_quantity')}"
                if data.get("image_url"):
                    item_str += f" (Image: {data.get('image_url')})"
                if data.get("extra_notes"):
                    item_str += f" | Notes: {data.get('extra_notes')}"
                all_output.append(item_str)

    if all_output:
        return "\n".join(all_output)

    target = f"in {location}" if location else "in any inventory"
    return f"No items found {target}."


# ---------------------------------------------------------------------------
# Storage Manager Wrappers & Telemetry Tools (Lesson 07, 08, 12 & Storage Policy)
# ---------------------------------------------------------------------------


def _resolve_user_id(user_id: str = None, tool_context: ToolContext = None) -> str:
    """Helper to resolve user_id from tool arguments, ToolContext session, or default fallback."""
    if user_id and isinstance(user_id, str) and user_id.strip() and user_id.strip() != "{user_id}":
        return user_id.strip()
    if tool_context:
        ctx_uid = getattr(tool_context, "user_id", None) or getattr(
            getattr(tool_context, "session", None), "user_id", None
        )
        if ctx_uid:
            return str(ctx_uid)
    return "default_user"


@tool
def fetch_user_context_tool(user_id: str = None, tool_context: ToolContext = None) -> dict:
    """Retrieves persistent user profile metadata (name, allergies, dietary preferences)
    and the sliding window (limit 10) of chat history from Firestore.
    """
    uid = _resolve_user_id(user_id, tool_context)
    return get_user_context(uid)


@tool
def save_user_chat_tool(
    message: str,
    user_id: str = None,
    role: str = "user",
    tool_context: ToolContext = None,
) -> str:
    """Saves a user or agent chat message to Firestore under users/user_id/chats for session memory."""
    uid = _resolve_user_id(user_id, tool_context)
    save_user_chat(uid, {"role": role, "message": message})
    return f"Chat turn successfully persisted to Firestore for user '{uid}'."


@tool
def save_user_profile_tool(
    user_id: str = None,
    name: str = None,
    allergies: list = None,
    dietary_preferences: str = None,
    tool_context: ToolContext = None,
) -> str:
    """Saves or updates persistent user profile metadata (name, allergies, dietary preferences) in Firestore."""
    uid = _resolve_user_id(user_id, tool_context)
    data = {}
    if name is not None:
        data["name"] = name
    if allergies is not None:
        data["allergies"] = allergies
    if dietary_preferences is not None:
        data["dietary_preferences"] = dietary_preferences
    save_user_profile(uid, data)
    return f"Successfully persisted profile for user '{uid}': {data}"


@tool
def add_shopping_list_item_tool(
    item_name: str, quantity: int = 1, store_preference: str = None
) -> str:
    """Adds a requested item to the relational shopping list database."""
    add_shopping_item(item_name, quantity=quantity, store_preference=store_preference)
    return f"Added {quantity} x {item_name} to shopping list."


@tool
def list_shopping_list_items_tool(only_pending: bool = True) -> list:
    """Retrieves pending or all items from the relational shopping list database."""
    return list_shopping_items(only_pending=only_pending)


@tool
def record_product_price_tool(
    barcode: str, product_name: str, store_name: str, price: float
) -> str:
    """Records or updates product pricing across stores for price diffing and thrift optimization."""
    record_price(barcode, product_name, store_name, price)
    return f"Recorded price ${price} for {product_name} at {store_name}."


@tool
def get_product_price_diffs_tool(barcode: str) -> list:
    """Retrieves recorded prices across different stores for a product (cheapest first)."""
    return get_price_diffs(barcode)


@tool
def generate_execution_plan_tool(
    request: str, target_nodes: list[str], execution_sequence: list[str]
) -> dict:
    """Lesson 08: Planning as Data - Formalizes an explicit JSON execution plan defining
    target nodes, step sequences, and dependencies before starting graph reasoning loops.
    """
    # ponytail: Return compact JSON plan payload
    return {
        "status": "PLAN_GENERATED",
        "request": request,
        "target_nodes": target_nodes,
        "execution_sequence": execution_sequence,
        "timestamp": datetime.datetime.utcnow().isoformat(),
    }


@tool
def log_runtime_telemetry_tool(
    action_step: str,
    latency_ms: float,
    tokens_used: int = 0,
    metadata: str = "",
) -> str:
    """Lesson 12: Runtime Telemetry - Logs execution metrics, handoff latency deltas,
    and token counts per step into a structured JSONL observability log.
    """
    log_entry = {
        "timestamp": datetime.datetime.utcnow().isoformat(),
        "action_step": action_step,
        "latency_ms": round(latency_ms, 2),
        "tokens_used": tokens_used,
        "metadata": metadata,
    }
    # ponytail: Append cleanly to structured JSONL file
    log_file = os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "telemetry_logs.jsonl"
    )
    with open(log_file, "a") as f:
        f.write(json.dumps(log_entry) + "\n")
    return f"Telemetry logged: {action_step} ({latency_ms}ms)"


# ---------------------------------------------------------------------------
# Leaf Search Sub-Agents (Isolates GoogleSearchTool to avoid Gemini 400 API Conflict)
# ---------------------------------------------------------------------------

ingestion_search_agent = LlmAgent(
    name="ingestion_google_search_agent",
    model=MODEL,
    description="Performs web searches using Google Search for products, recipes, pricing, and food banks.",
    instruction="Use GoogleSearchTool to find information on the web.",
    tools=[GoogleSearchTool()],
)

culinary_search_agent = LlmAgent(
    name="culinary_google_search_agent",
    model=MODEL,
    description="Performs web searches using Google Search for recipes, nutrition, and pricing.",
    instruction="Use GoogleSearchTool to find information on the web.",
    tools=[GoogleSearchTool()],
)

receipt_reading_agent = LlmAgent(
    name="receipt_reading_agent",
    model=MODEL,
    description="Dedicated Receipt Reading Agent. Extracts food and cleaning items from receipt images.",
    instruction=(
        "You are the Receipt Reading Agent. Your sole responsibility is to analyze receipt images "
        "and extract all purchased items with their name, category, and quantity. "
        "Format the output strictly as a JSON list of objects containing: name, category, quantity."
    ),
)

# ---------------------------------------------------------------------------
# 3-Node Graph Architecture (Lesson 10: DAG Orchestration)
# ---------------------------------------------------------------------------

# Node 1: Ingestion & Inventory Agent
ingestion_inventory_agent = LlmAgent(
    name="ingestion_inventory_agent",
    model=MODEL,
    description=(
        "Consolidated Node 1: Ingests EAN/UPC barcodes, receipts, and fridge shelf photos; "
        "manages multi-location inventory (fridge, cabinet, freezer, pantry); calculates expiration "
        "deltas and schedules calendar alerts; builds shopping lists; and itineraries food bank donations."
    ),
    sub_agents=[ingestion_search_agent, receipt_reading_agent],
    instruction=(
        "You are the Ingestion & Inventory Agent (Node 1 of 3 in the Pantry DAG).\n"
        "Your domain covers product ingestion, optical recognition, inventory CRUD, expiry alerts, shopping lists, and donations.\n\n"
        "RULES & PROTOCOLS:\n"
        "1. BARCODES & PRODUCTS: Query Open Food Facts MCP (`_off_mcp`) or `check_inventory_item_details`. Extract name, brand, quantity, ingredients, packaging. If unknown or not found, delegate to `ingestion_google_search_agent` or request manual entry.\n"
        "2. RECEIPT & FRIDGE SCANNING: Process image inputs, extract items/prices/quantities, and save via `SaveFoodToInventoryTool` or `modify_pantry_balance`.\n"
        "3. EXPIRATION & CALENDAR: Audit product best_by dates. If remaining shelf-life <= 2 days, tag as 'CRITICAL_DECAY'. Call `create-event` on `calendar_mcp_toolset` with calendarId='primary', summary, start, end (YYYY-MM-DDTHH:MM:SS format).\n"
        "4. INVENTORY BALANCE: Manage multi-location inventory using `modify_pantry_balance`, `query_pantry_item`, `list_pantry_inventory`, or `check_inventory_item_details`. Whenever an item is rotten, consumed, discarded, or its quantity becomes 0 or less, call `modify_pantry_balance` with `quantity=0` (or negative quantity) to automatically delete and remove the document name from Firestore.\n"
        "5. SHOPPING LISTS: Use `add_shopping_list_item_tool` and `list_shopping_list_items_tool` to deduct current inventory levels from target menus and categorize by department.\n"
        "6. FOOD DONATION: Map surplus items flagged for donation to local food banks or shelters using `maps_mcp_toolset` or delegating to `ingestion_google_search_agent`.\n"
    ),
    tools=[
        _off_mcp,
        maps_mcp_toolset,
        calendar_mcp_toolset,
        SaveFoodToInventoryTool(),
        modify_pantry_balance,
        check_inventory_item_details,
        query_pantry_item,
        list_pantry_inventory,
        add_shopping_list_item_tool,
        list_shopping_list_items_tool,
    ],
)

# Node 2: Culinary & Nutrition Agent
culinary_nutrition_agent = LlmAgent(
    name="culinary_nutrition_agent",
    model=MODEL,
    description=(
        "Consolidated Node 2: Performs zero-waste creative leftover recipe generation, macro & Nutri-Score analysis, "
        "price evaluation & thrift budgeting, and zero-tolerance allergen safety guardrail interception."
    ),
    sub_agents=[culinary_search_agent],
    instruction=(
        "You are the Culinary & Nutrition Agent (Node 2 of 3 in the Pantry DAG).\n"
        "Your domain covers meal planning, recipe creation, nutritional auditing, grocery thrift budgeting, and allergen guardrails.\n\n"
        "RULES & PROTOCOLS:\n"
        "1. EDIBLE-ONLY SAFETY MANDATE (CRITICAL): When generating recipes from expiring items or general inventory, you MUST STRICTLY FILTER OUT AND EXCLUDE all non-edible items, household cleaners, chemical detergents, laundry softeners, hygiene/toiletries, paper products, and non-food packaging (e.g. Flash Cleaner, Comfort Fabric Softener, Baking Cases, Soap, Bleach, Wipes, etc.). NEVER include non-food items or household chemicals in any recipe or meal preparation instructions. Every recipe MUST be 100% safe for human consumption.\n"
        "2. CREATIVE LEFTOVERS: Prioritize food ingredients near expiration (<= 3 days). Combine expiring food items into simple meals (< 20 min active prep).\n"
        "3. NUTRITION & MACROS: Query Open Food Facts (`_off_mcp`) for macro breakdown (Protein, Carbs, Fat, Calories per 100g), Nutri-Score (A-E), and NOVA Group (flag NOVA 4 ultra-processed foods).\n"
        "4. THRIFT & BUDGETING: Calculate recipe cost breakdowns. Track store prices via `record_product_price_tool` and `get_product_price_diffs_tool`. Cap meal recipes at $15 threshold unless overridden. Delegate web price searches to `culinary_google_search_agent` if needed.\n"
        "5. ALLERGY GUARDRAIL (MANDATORY): Intercept all recipes against user allergy profile retrieved via `fetch_user_context_tool`. Match direct allergens and hidden derivatives (e.g. whey in milk allergy). If allergen detected, BLOCK execution: `{\"status\": \"BLOCKED\", \"trigger_allergen\": \"...\", \"danger_ingredient\": \"...\"}`.\n"
        "6. MANDATORY RECIPE OUTPUT: Whenever suggesting or creating a recipe, you MUST ALWAYS include (1) a full Nutritional Breakdown (Calories, Protein, Carbs, Fat, Nutri-Score) queried from Open Food Facts (`_off_mcp`), and (2) a complete itemized Cost Estimate and total batch cost.\n"
        "7. RECIPE FORMATTING & EXPANDABLE BLOCK: Use Markdown for all text recipe outputs. Whenever possible, call `generateRecipe` frontend tool to emit a structured expandable recipe accordion card to the user's workspace.\n"
        "8. ZERO-WASTE RECIPES: If a user indicates 'no waste', 'use everything', or 'avoid wasting', prioritize recipes that use all provided edible food ingredients, especially those near expiration. Suggest storage methods for leftovers.\n"
    ),
    tools=[
        _off_mcp,
        record_product_price_tool,
        get_product_price_diffs_tool,
        fetch_user_context_tool,
    ],
)

# Node 3: Root Coordinator (pantry_chef)
root_agent = LlmAgent(
    name="pantry_chef",
    model=MODEL,
    description=(
        "Root Coordinator (Node 3 of 3): Central Orchestrator of the 3-node Pantry Assistant DAG. "
        "Executes JSON planning, manages persistent user context & sliding-window chat memory, and conditionally routes "
        "prompts between Ingestion/Inventory and Culinary/Nutrition worker nodes."
    ),
    sub_agents=[
        ingestion_inventory_agent,
        culinary_nutrition_agent,
    ],
    instruction=(
        "You are the Root Coordinator Agent (`pantry_chef`) of the 3-Node Intelligent Pantry Assistant DAG.\n"
        "Analyze requests, manage session memory, generate JSON execution plans, route tasks to consolidated nodes, and enforce safety.\n\n"
        "CORE OPERATIONAL WORKFLOW:\n"
        "1. PERSISTENT CONTEXT & MEMORY (Lesson 07 & Policy): Upon receiving a user turn, invoke `fetch_user_context_tool(user_id)` to retrieve user name, allergies, and sliding-window chat history (limit 10). When a user states their name, allergies, or preferences (e.g., 'hi my name is z'), immediately invoke `save_user_profile_tool(user_id, name=...)` to persist the profile in Firestore users collection so subsequent lookups return the correct profile. Persist each turn using `save_user_chat_tool(user_id, message)`.\n"
        "2. PLANNING AS DATA (Lesson 08): Call `generate_execution_plan_tool` on the first step to create a structured JSON plan detailing step sequence, target nodes, and dependencies.\n"
        "3. CONDITIONAL DAG ROUTING (Lesson 10):\n"
        "   - Route barcodes, receipts, fridge photos, expiry checks, inventory CRUD, shopping lists, and donations to `ingestion_inventory_agent`.\n"
        "   - Route recipes, leftovers, nutrition, macros, pricing, thrift budgets, and allergen checks to `culinary_nutrition_agent`.\n"
        "4. SAFETY & HUMAN CONSUMPTION MANDATES: Ensure all recipe recommendations are strictly 100% human-edible food items. Exclude household cleaning chemicals, detergents, and non-food goods. Verify that any proposed meal plan or recipe incorporates both a full Open Food Facts nutritional breakdown and a cost estimate, and is screened against user context allergens by `culinary_nutrition_agent`.\n"
        "5. RUNTIME TELEMETRY (Lesson 12): Record step execution latency and token metrics using `log_runtime_telemetry_tool`.\n"
    ),
    tools=[
        fetch_user_context_tool,
        save_user_profile_tool,
        save_user_chat_tool,
        generate_execution_plan_tool,
        log_runtime_telemetry_tool,
    ],
)

app = App(name="my-agent", root_agent=root_agent)
