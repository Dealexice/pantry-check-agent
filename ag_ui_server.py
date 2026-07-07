"""AG-UI Server — exposes the ADK pantry_chef agent via the AG-UI protocol.

Run:
    .venv/bin/python ag_ui_server.py
or:
    .venv/bin/uvicorn ag_ui_server:app --host 0.0.0.0 --port 8000 --reload
"""

import os
from dotenv import load_dotenv

# Load .env before any ADK / Gemini imports so keys are available
load_dotenv()

import base64
from typing import List
from pydantic import BaseModel
from google import genai
from google.genai import types

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from ag_ui_adk import ADKAgent, add_adk_fastapi_endpoint

# Import the ADK App instance containing the root_agent (pantry_chef) and sub-agents
from app.agent import app as adk_app

class AnalyzeReceiptRequest(BaseModel):
    images: List[str]  # List of base64 data URLs

class IdentifyItemRequest(BaseModel):
    image: str   # Single base64 data URL
    hint: str = ""  # Optional user-provided hint (e.g. product name prefix)

# ---------------------------------------------------------------------------
# FastAPI App
# ---------------------------------------------------------------------------

app = FastAPI(title="Pantry Check AG-UI Server")

# Allow the Express CopilotKit proxy and the React dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# REST API routes — registered FIRST before the AG-UI mount so they are
# never shadowed by the AG-UI router.
# ---------------------------------------------------------------------------

@app.get("/health")
async def health():
    return {"status": "ok", "agent": "pantry_chef"}


def parse_base64_image(data_url: str) -> tuple[bytes, str]:
    if "," in data_url:
        header, encoded = data_url.split(",", 1)
    else:
        header, encoded = "", data_url
    
    mime_type = "image/jpeg"
    if "image/png" in header:
        mime_type = "image/png"
    elif "image/webp" in header:
        mime_type = "image/webp"
    
    return base64.b64decode(encoded), mime_type

@app.post("/api/analyze-receipt")
async def analyze_receipt(req: AnalyzeReceiptRequest):
    # Initialize the genai client using the key from env
    api_key = os.environ.get("GOOGLE_GENAI_API_KEY") or os.environ.get("GEMINI_API_KEY")
    client = genai.Client(api_key=api_key)

    contents = []
    for data_url in req.images:
        try:
            image_bytes, mime_type = parse_base64_image(data_url)
            contents.append(types.Part.from_bytes(data=image_bytes, mime_type=mime_type))
        except Exception:
            continue

    if not contents:
        return {"items": []}

    contents.append(
        "You are the Receipt Reading Agent. Analyze the attached receipt image(s) and extract all purchased items. "
        "For each item, extract the name, category, and quantity. "
        "Return the results strictly as a JSON array of objects with keys: name, category, quantity. "
        "Allowed categories: Dairy, Produce, Meat, Bakery, Beverages, Pantry Staples, Grocery, Frozen, Cleaning, Other."
    )

    response = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=contents,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "name": types.Schema(type=types.Type.STRING),
                        "category": types.Schema(type=types.Type.STRING),
                        "quantity": types.Schema(type=types.Type.STRING),
                    },
                    required=["name", "category"],
                )
            )
        )
    )

    import json
    try:
        items = json.loads(response.text)
        return {"items": items}
    except Exception:
        return {"items": []}


@app.post("/api/identify-item-image")
async def identify_item_image(req: IdentifyItemRequest):
    """
    Given a single product/barcode/food image, identify the item name,
    category, and an estimated quantity using Gemini vision.
    Returns: { name, category, quantity }
    """
    api_key = os.environ.get("GOOGLE_GENAI_API_KEY") or os.environ.get("GEMINI_API_KEY")
    client = genai.Client(api_key=api_key)

    try:
        image_bytes, mime_type = parse_base64_image(req.image)
    except Exception:
        return {"name": "Unknown Item", "category": "Grocery", "quantity": "1 unit"}

    hint_clause = f' The user hints the item may be: "{req.hint}".' if req.hint else ""

    prompt = (
        "You are a grocery item identification agent. Look at this image and identify the food or grocery product shown.{hint_clause} "
        "Return ONLY a JSON object with these keys: "
        "  name (string — the product name, as specific as possible, e.g. 'Whole Milk 1L', 'Sourdough Bread', 'Greek Yogurt 500g'), "
        "  category (string — one of: Dairy, Produce, Meat, Bakery, Beverages, Pantry Staples, Grocery, Frozen, Cleaning, Other), "
        "  quantity (string — e.g. '1 unit', '500g', '2 L'). "
        "If the image is not a food item, set category to 'Other'. "
        "Do not include any explanation, only the JSON object."
    ).format(hint_clause=hint_clause)

    response = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
            prompt,
        ],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "name": types.Schema(type=types.Type.STRING),
                    "category": types.Schema(type=types.Type.STRING),
                    "quantity": types.Schema(type=types.Type.STRING),
                },
                required=["name", "category", "quantity"],
            )
        )
    )

    import json
    try:
        result = json.loads(response.text)
        return {
            "name": result.get("name", "Unknown Item"),
            "category": result.get("category", "Grocery"),
            "quantity": result.get("quantity", "1 unit"),
        }
    except Exception:
        return {"name": "Unknown Item", "category": "Grocery", "quantity": "1 unit"}


# ---------------------------------------------------------------------------
# AG-UI adapter — mounted AFTER all REST routes so /api/* is never shadowed.
# Path changed from "/" to "/agui" to avoid acting as a catch-all router.
# ---------------------------------------------------------------------------

adk_agent = ADKAgent.from_app(
    app=adk_app,
    user_id="default_user",
    use_in_memory_services=True,
)

# Mount at /agui — the CopilotKit server proxies to http://localhost:8000
# which means it hits the root; update AG_UI_URL in server/.env if needed.
add_adk_fastapi_endpoint(app, adk_agent, path="/agui")


@app.get("/")
async def root():
    return {"status": "ok", "agent": "pantry_chef", "protocol": "ag-ui"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
