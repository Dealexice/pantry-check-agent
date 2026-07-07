"""
Unit Tests — Firestore Sync Feature
Phase 3: Automated Test Suite

Tests:
  - storage_manager: list_inventory, save_inventory_item, delete_inventory_item,
                     add_shopping_item, list_shopping_items,
                     log_timeline_item, list_timeline_items, undo_timeline_item
  - collectionFor helper logic
  - serialize helper (timestamp handling)

All Firestore calls are mocked via unittest.mock so no real Firebase connection needed.
"""

import datetime
import sys
import types
import unittest
from unittest.mock import MagicMock, patch, call

# ---------------------------------------------------------------------------
# Minimal Firebase stubs so storage_manager can import without credentials
# ---------------------------------------------------------------------------

# Create stub firebase_admin package
firebase_admin_stub = types.ModuleType("firebase_admin")
firebase_admin_stub._apps = {}


class _QueryStub:
    DESCENDING = "DESCENDING"


firebase_admin_stub.Query = _QueryStub()

credentials_stub = types.ModuleType("firebase_admin.credentials")
credentials_stub.Certificate = MagicMock()

firestore_stub = types.ModuleType("firebase_admin.firestore")
firestore_stub.client = MagicMock()
firestore_stub.SERVER_TIMESTAMP = "SERVER_TIMESTAMP"
firestore_stub.Query = _QueryStub()

storage_stub = types.ModuleType("firebase_admin.storage")
storage_stub.bucket = MagicMock()

firebase_admin_stub.credentials = credentials_stub
firebase_admin_stub.firestore = firestore_stub
firebase_admin_stub.storage = storage_stub
firebase_admin_stub.initialize_app = MagicMock()

# Stub google.adk modules
google_stub = types.ModuleType("google")
google_adk_stub = types.ModuleType("google.adk")
google_adk_tools_stub = types.ModuleType("google.adk.tools")
base_tool_stub = types.ModuleType("google.adk.tools.base_tool")
tool_context_stub = types.ModuleType("google.adk.tools.tool_context")


class _BaseTool:
    def __init__(self, name, description):
        self.name = name
        self.description = description


base_tool_stub.BaseTool = _BaseTool
tool_context_stub.ToolContext = MagicMock()

google_genai_stub = types.ModuleType("google.genai")
genai_types_stub = types.ModuleType("google.genai.types")


class _TypeEnum:
    OBJECT = "OBJECT"
    STRING = "STRING"


class _Schema:
    def __init__(self, **kwargs):
        self.__dict__.update(kwargs)


class _FunctionDeclaration:
    def __init__(self, **kwargs):
        self.__dict__.update(kwargs)


class _Type:
    OBJECT = "OBJECT"
    STRING = "STRING"


genai_types_stub.Schema = _Schema
genai_types_stub.FunctionDeclaration = _FunctionDeclaration
genai_types_stub.Type = _Type()

google_stub.adk = google_adk_stub
google_stub.genai = google_genai_stub
google_adk_stub.tools = google_adk_tools_stub
google_adk_tools_stub.base_tool = base_tool_stub
google_adk_tools_stub.tool_context = tool_context_stub
google_genai_stub.types = genai_types_stub

sys.modules.update({
    "firebase_admin": firebase_admin_stub,
    "firebase_admin.credentials": credentials_stub,
    "firebase_admin.firestore": firestore_stub,
    "firebase_admin.storage": storage_stub,
    "google": google_stub,
    "google.adk": google_adk_stub,
    "google.adk.tools": google_adk_tools_stub,
    "google.adk.tools.base_tool": base_tool_stub,
    "google.adk.tools.tool_context": tool_context_stub,
    "google.genai": google_genai_stub,
    "google.genai.types": genai_types_stub,
})

# SQLAlchemy — real import is fine, just using in-memory SQLite
import os
os.environ["SQLITE_DB_PATH"] = ":memory:"
os.environ["FIREBASE_CREDENTIALS"] = "/nonexistent/path.json"  # Forces no-op init

# Now import storage_manager directly to avoid triggering app/__init__.py
import importlib.util
spec = importlib.util.spec_from_file_location("storage_manager", os.path.join(os.path.dirname(__file__), "../../app/storage_manager.py"))
storage = importlib.util.module_from_spec(spec)
sys.modules["app.storage_manager"] = storage
spec.loader.exec_module(storage)



# ---------------------------------------------------------------------------
# Test: get_collection_name helper
# ---------------------------------------------------------------------------

class TestGetCollectionName(unittest.TestCase):
    def test_default_is_fridge_inventory(self):
        self.assertEqual(storage.get_collection_name(None), "fridge_inventory")

    def test_empty_string_defaults_to_fridge(self):
        self.assertEqual(storage.get_collection_name(""), "fridge_inventory")

    def test_fridge_appends_inventory(self):
        self.assertEqual(storage.get_collection_name("fridge"), "fridge_inventory")

    def test_cabinet_appends_inventory(self):
        self.assertEqual(storage.get_collection_name("cabinet"), "cabinet_inventory")

    def test_already_suffixed_stays_as_is(self):
        self.assertEqual(storage.get_collection_name("freezer_inventory"), "freezer_inventory")

    def test_strips_whitespace(self):
        self.assertEqual(storage.get_collection_name("  pantry  "), "pantry_inventory")

    def test_uppercased_normalised(self):
        self.assertEqual(storage.get_collection_name("Freezer"), "freezer_inventory")


# ---------------------------------------------------------------------------
# Test: save_inventory_item
# ---------------------------------------------------------------------------

class TestSaveInventoryItem(unittest.TestCase):
    def _make_mock_db(self):
        mock_db = MagicMock()
        storage.db = mock_db
        return mock_db

    def test_saves_item_to_correct_collection(self):
        mock_db = self._make_mock_db()
        storage.save_inventory_item("item-1", {"name": "Milk", "current_quantity": 2}, location="fridge")
        mock_db.collection.assert_called_with("fridge_inventory")
        mock_db.collection().document.assert_called_with("item-1")
        mock_db.collection().document().set.assert_called_once()

    def test_deletes_when_quantity_zero(self):
        mock_db = self._make_mock_db()
        storage.save_inventory_item("item-2", {"name": "Empty", "current_quantity": 0}, location="pantry")
        mock_db.collection().document().delete.assert_called_once()

    def test_deletes_when_quantity_negative(self):
        mock_db = self._make_mock_db()
        storage.save_inventory_item("item-3", {"name": "Gone", "quantity": -1}, location="freezer")
        mock_db.collection().document().delete.assert_called_once()

    def test_saves_when_quantity_positive(self):
        mock_db = self._make_mock_db()
        storage.save_inventory_item("item-4", {"name": "Eggs", "current_quantity": 12}, location="fridge")
        mock_db.collection().document().set.assert_called_once()


# ---------------------------------------------------------------------------
# Test: list_inventory
# ---------------------------------------------------------------------------

class TestListInventory(unittest.TestCase):
    def test_returns_items_as_list_of_dicts(self):
        mock_doc = MagicMock()
        mock_doc.id = "abc123"
        mock_doc.to_dict.return_value = {"name": "Cheese", "current_quantity": 1}

        mock_db = MagicMock()
        mock_db.collection().stream.return_value = [mock_doc]
        storage.db = mock_db

        result = storage.list_inventory("fridge")
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["id"], "abc123")
        self.assertEqual(result[0]["name"], "Cheese")

    def test_returns_empty_when_db_none(self):
        storage.db = None
        result = storage.list_inventory("fridge")
        self.assertEqual(result, [])


# ---------------------------------------------------------------------------
# Test: Shopping list helpers
# ---------------------------------------------------------------------------

class TestShoppingList(unittest.TestCase):
    def setUp(self):
        # Ensure fresh in-memory DB each test
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker
        storage.engine = create_engine("sqlite:///:memory:")
        storage.Session = sessionmaker(bind=storage.engine)
        storage.Base.metadata.create_all(storage.engine)

    def test_add_and_list_shopping_item(self):
        storage.add_shopping_item("Bread", quantity=2, store_preference="Tesco")
        items = storage.list_shopping_items(only_pending=True)
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["item_name"], "Bread")
        self.assertEqual(items[0]["quantity"], 2)
        self.assertFalse(items[0]["purchased"])

    def test_only_pending_filters_purchased(self):
        storage.add_shopping_item("Butter")
        storage.add_shopping_item("Jam")
        # Mark first as purchased via session directly
        session = storage.Session()
        item = session.query(storage.ShoppingItem).filter_by(item_name="Butter").first()
        item.purchased = True
        session.commit()
        session.close()

        items = storage.list_shopping_items(only_pending=True)
        names = [i["item_name"] for i in items]
        self.assertNotIn("Butter", names)
        self.assertIn("Jam", names)


# ---------------------------------------------------------------------------
# Test: Timeline helpers
# ---------------------------------------------------------------------------

class TestTimeline(unittest.TestCase):
    def test_log_timeline_item(self):
        mock_db = MagicMock()
        storage.db = mock_db

        storage.log_timeline_item(
            "item-99",
            {"name": "Yogurt", "location": "fridge", "current_quantity": "200ml"},
            status="Finished",
        )
        mock_db.collection.assert_called_with("timeline")
        mock_db.collection().document.assert_called_with("item-99")
        mock_db.collection().document().set.assert_called_once()
        call_args = mock_db.collection().document().set.call_args[0][0]
        self.assertEqual(call_args["status"], "Finished")
        self.assertEqual(call_args["item_name"], "Yogurt")

    def test_list_timeline_items_returns_empty_when_db_none(self):
        storage.db = None
        result = storage.list_timeline_items()
        self.assertEqual(result, [])

    def test_undo_timeline_item_returns_error_when_not_found(self):
        mock_db = MagicMock()
        mock_doc = MagicMock()
        mock_doc.exists = False
        mock_db.collection().document().get.return_value = mock_doc
        storage.db = mock_db

        result = storage.undo_timeline_item("nonexistent-id")
        self.assertFalse(result["success"])
        self.assertIn("not found", result["error"])

    def test_undo_timeline_item_restores_to_inventory(self):
        mock_db = MagicMock()
        mock_doc = MagicMock()
        mock_doc.exists = True
        mock_doc.to_dict.return_value = {
            "item_name": "Apple",
            "location": "fridge",
            "quantity": "3 pcs",
            "expirationDate": "2026-12-01",
        }
        mock_db.collection().document().get.return_value = mock_doc
        storage.db = mock_db

        result = storage.undo_timeline_item("item-restore-123")
        self.assertTrue(result["success"])
        self.assertEqual(result["restored_item"]["name"], "Apple")
        # Confirm delete was called on timeline
        mock_db.collection().document().delete.assert_called_once()


# ---------------------------------------------------------------------------
# Test: Save / Get inventory item (round-trip)
# ---------------------------------------------------------------------------

class TestInventoryItemRoundTrip(unittest.TestCase):
    def test_get_returns_empty_when_doc_does_not_exist(self):
        mock_doc = MagicMock()
        mock_doc.exists = False
        mock_db = MagicMock()
        mock_db.collection().document().get.return_value = mock_doc
        storage.db = mock_db

        result = storage.get_inventory_item("missing-id", location="fridge")
        self.assertEqual(result, {})

    def test_get_returns_dict_when_doc_exists(self):
        mock_doc = MagicMock()
        mock_doc.exists = True
        mock_doc.to_dict.return_value = {"name": "Butter", "current_quantity": 1}
        mock_db = MagicMock()
        mock_db.collection().document().get.return_value = mock_doc
        storage.db = mock_db

        result = storage.get_inventory_item("butter-id", location="fridge")
        self.assertEqual(result["name"], "Butter")


if __name__ == "__main__":
    unittest.main(verbosity=2)
