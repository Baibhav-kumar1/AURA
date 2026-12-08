from __future__ import annotations

from typing import Any, Dict, List


VOICE_CATALOG: Dict[str, List[Dict[str, str]]] = {
    "openai": [
        {"id": "sage", "label": "Sage", "character": "Calm, thoughtful, grounded"},
        {"id": "ash", "label": "Ash", "character": "Crisp, direct, analytical"},
        {"id": "coral", "label": "Coral", "character": "Warm, articulate, poised"},
        {"id": "ballad", "label": "Ballad", "character": "Expressive, empathetic, conversational"},
        {"id": "echo", "label": "Echo", "character": "Steady, clear, measured"},
        {"id": "verse", "label": "Verse", "character": "Dynamic, inquisitive, natural"},
        {"id": "shimmer", "label": "Shimmer", "character": "Gentle, reassuring, unhurried"},
        {"id": "alloy", "label": "Alloy", "character": "Balanced, neutral, versatile"},
    ],
    "gemini": [
        {"id": "Puck", "label": "Puck", "character": "Upbeat, curious, conversational"},
        {"id": "Aoede", "label": "Aoede", "character": "Warm, reflective, natural"},
        {"id": "Charon", "label": "Charon", "character": "Deep, steady, authoritative"},
        {"id": "Kore", "label": "Kore", "character": "Clear, calm, empathetic"},
        {"id": "Fenrir", "label": "Fenrir", "character": "Direct, energetic, focused"},
        {"id": "Zephyr", "label": "Zephyr", "character": "Light, approachable, smooth"},
    ],
}

MENTOR_VOICE_TOOLS: List[Dict[str, Any]] = [
    {
        "type": "function",
        "name": "search_knowledge_base",
        "description": (
            "Search the user's uploaded documents, PDFs, books, strategy files, and reference notes "
            "to answer questions grounded in their personal knowledge center."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "Natural language search query for relevant knowledge chunks.",
                }
            },
            "required": ["query"],
        },
    },
    {
        "type": "function",
        "name": "recall_memory",
        "description": (
            "Retrieve persistent memories from previous mentoring sessions, including ongoing projects, "
            "long-term goals, previous decisions, and learning/communication preferences."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "Topic, project, or context to recall from memory.",
                }
            },
            "required": ["query"],
        },
    },
    {
        "type": "function",
        "name": "save_memory_observation",
        "description": (
            "Save a meaningful, durable insight (goal, ongoing project, decision, or preference) "
            "for future sessions. Never save passwords, secrets, or transient emotions."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "category": {
                    "type": "string",
                    "enum": [
                        "personal_preferences",
                        "learning_preferences",
                        "long_term_goals",
                        "ongoing_projects",
                        "previous_decisions",
                        "communication_preferences",
                        "conversation_context",
                        "mentoring_observations",
                    ],
                },
                "content": {
                    "type": "string",
                    "description": "Concise, factual statement to remember.",
                },
            },
            "required": ["category", "content"],
        },
    },
]
