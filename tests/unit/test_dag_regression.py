# Copyright 2026 Google LLC
# Unit & Regression Test Matrix for 3-Node DAG Architecture

import pytest
from app.agent import (
    root_agent,
    ingestion_inventory_agent,
    culinary_nutrition_agent,
    app,
)


def test_dag_node_structure():
    """Validates that the root agent has exactly 2 consolidated sub-agents."""
    assert root_agent.name == "pantry_chef"
    assert len(root_agent.sub_agents) == 2
    sub_agent_names = [agent.name for agent in root_agent.sub_agents]
    assert "ingestion_inventory_agent" in sub_agent_names
    assert "culinary_nutrition_agent" in sub_agent_names


def test_ingestion_inventory_agent_tools():
    """Validates tool preservation for the Ingestion & Inventory node."""
    tool_names = [getattr(t, "name", str(t)) for t in ingestion_inventory_agent.tools]
    assert "modify_pantry_balance" in tool_names
    assert "check_inventory_item_details" in tool_names
    assert "query_pantry_item" in tool_names
    assert "list_pantry_inventory" in tool_names
    assert "save_food_to_inventory" in tool_names
    assert "add_shopping_list_item_tool" in tool_names
    assert "list_shopping_list_items_tool" in tool_names


def test_culinary_nutrition_agent_tools():
    """Validates tool preservation for the Culinary & Nutrition node."""
    tool_names = [getattr(t, "name", str(t)) for t in culinary_nutrition_agent.tools]
    assert "record_product_price_tool" in tool_names
    assert "get_product_price_diffs_tool" in tool_names
    assert "fetch_user_context_tool" in tool_names


def test_root_coordinator_memory_and_telemetry_tools():
    """Validates memory, profile, planning, and telemetry hooks on Root Coordinator."""
    tool_names = [getattr(t, "name", str(t)) for t in root_agent.tools]
    assert "fetch_user_context_tool" in tool_names
    assert "save_user_profile_tool" in tool_names
    assert "save_user_chat_tool" in tool_names
    assert "generate_execution_plan_tool" in tool_names
    assert "log_runtime_telemetry_tool" in tool_names


def test_modify_pantry_balance_zero_quantity():
    """Validates that quantity <= 0 triggers document deletion instead of setting negative quantity."""
    from unittest.mock import MagicMock, patch
    from app.agent import modify_pantry_balance

    with patch("app.agent.firestore.client") as mock_client:
        mock_doc = MagicMock()
        mock_doc.get().exists = True
        mock_client.return_value.collection.return_value.document.return_value = mock_doc

        result = modify_pantry_balance.func(item_name="apples", quantity=-5, location="fridge")
        assert "removed" in result.lower()
        mock_doc.delete.assert_called()


