from __future__ import annotations

import asyncio
import json
import ssl
from typing import Any, Dict, Optional

import certifi
import websockets
from fastapi import WebSocket, WebSocketDisconnect
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.providers.base import MENTOR_VOICE_TOOLS, VOICE_CATALOG
from app.services.memory_service import create_memory_item, search_memories
from app.services.rag_service import search_knowledge


def _resolve_gemini_voice(voice_name: str) -> str:
    valid = {v["id"] for v in VOICE_CATALOG["gemini"]}
    if voice_name in valid:
        return voice_name
    return "Aoede"


def _gemini_function_declarations() -> list[dict[str, Any]]:
    decls = []
    for tool in MENTOR_VOICE_TOOLS:
        decls.append(
            {
                "name": tool["name"],
                "description": tool["description"],
                "parameters": tool["parameters"],
            }
        )
    return decls


async def execute_voice_tool(
    db: AsyncSession,
    tool_name: str,
    args: Dict[str, Any],
    owner_id: str,
    mentor_id: Optional[str],
    session_id: Optional[str],
    openai_api_key: str = "",
    gemini_api_key: str = "",
) -> Dict[str, Any]:
    if tool_name == "search_knowledge_base":
        query = str(args.get("query", "")).strip()
        hits = await search_knowledge(
            db,
            query=query,
            owner_id=owner_id,
            mentor_id=mentor_id,
            top_k=4,
            openai_api_key=openai_api_key,
            gemini_api_key=gemini_api_key,
        )
        return {
            "results": [
                {"source": h["title"], "doc_type": h["doc_type"], "excerpt": h["content"][:700]}
                for h in hits
            ]
        }

    if tool_name == "recall_memory":
        query = str(args.get("query", "")).strip()
        memories = await search_memories(
            db,
            query=query,
            owner_id=owner_id,
            mentor_id=mentor_id,
            approved_only=True,
            limit=6,
            openai_api_key=openai_api_key,
            gemini_api_key=gemini_api_key,
        )
        return {
            "memories": [
                {"category": m.category, "content": m.content, "context": m.context_summary}
                for m in memories
            ]
        }

    if tool_name == "save_memory_observation":
        cat = str(args.get("category", "mentoring_observations"))
        content = str(args.get("content", "")).strip()
        item = await create_memory_item(
            db,
            category=cat,
            content=content,
            owner_id=owner_id,
            mentor_id=mentor_id,
            source_session_id=session_id,
            is_approved=(cat != "mentoring_observations"),
            openai_api_key=openai_api_key,
            gemini_api_key=gemini_api_key,
        )
        return {"saved": item is not None, "pending_user_approval": (cat == "mentoring_observations")}

    return {"error": f"Unknown tool: {tool_name}"}


async def relay_gemini_live_session(
    client_ws: WebSocket,
    db: AsyncSession,
    api_key: str,
    instructions: str,
    voice_name: str,
    owner_id: str,
    mentor_id: Optional[str],
    session_id: str,
    openai_api_key: str = "",
    language: str = "",
) -> None:
    """
    Secure server-side WebSocket bridge between the browser and Google Gemini Live API
    (BidiGenerateContent). Keeps the Gemini API key strictly on the backend and
    handles real-time 16kHz PCM input, 24kHz PCM output, barge-in interruption events,
    and live RAG/Memory tool calls.
    """
    gemini_url = (
        "wss://generativelanguage.googleapis.com/ws/"
        "google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent"
        f"?key={api_key}"
    )
    resolved_voice = _resolve_gemini_voice(voice_name)

    ssl_ctx = ssl.create_default_context(cafile=certifi.where())

    try:
        async with websockets.connect(gemini_url, ssl=ssl_ctx, max_size=16 * 1024 * 1024) as gemini_ws:
            setup_msg = {
                "setup": {
                    "model": f"models/{settings.GEMINI_LIVE_MODEL}",
                    "generationConfig": {
                        "responseModalities": ["AUDIO"],
                        "speechConfig": {
                            "voiceConfig": {
                                "prebuiltVoiceConfig": {
                                    "voiceName": resolved_voice,
                                }
                            }
                        },
                    },
                    "systemInstruction": {"parts": [{"text": instructions}]},
                    "inputAudioTranscription": {},
                    "outputAudioTranscription": {},
                    "tools": [{"functionDeclarations": _gemini_function_declarations()}],
                }
            }
            await gemini_ws.send(json.dumps(setup_msg))

            async def client_to_gemini() -> None:
                while True:
                    raw = await client_ws.receive_text()
                    payload = json.loads(raw)
                    msg_type = payload.get("type")

                    if msg_type == "audio_chunk":
                        b64_audio = payload.get("data", "")
                        if b64_audio:
                            await gemini_ws.send(
                                json.dumps(
                                    {
                                        "realtimeInput": {
                                            "mediaChunks": [
                                                {
                                                    "mimeType": "audio/pcm;rate=16000",
                                                    "data": b64_audio,
                                                }
                                            ]
                                        }
                                    }
                                )
                            )
                    elif msg_type == "context_update":
                        note = payload.get("text", "").strip()
                        if note:
                            await gemini_ws.send(
                                json.dumps(
                                    {
                                        "clientContent": {
                                            "turns": [{"role": "user", "parts": [{"text": note}]}],
                                            "turnComplete": False,
                                        }
                                    }
                                )
                            )
                    elif msg_type == "end":
                        break

            async def gemini_to_client() -> None:
                async for raw_msg in gemini_ws:
                    data = json.loads(raw_msg)

                    if "setupComplete" in data:
                        await client_ws.send_json({"type": "ready", "provider": "gemini", "voice": resolved_voice})
                        lang_note = (
                            f" in {language} ONLY"
                            if language and not language.lower().startswith("auto")
                            else ""
                        )
                        await gemini_ws.send(
                            json.dumps(
                                {
                                    "clientContent": {
                                        "turns": [
                                            {
                                                "role": "user",
                                                "parts": [
                                                    {
                                                        "text": (
                                                            f"[Session connected] Speak first{lang_note}: warmly greet the user "
                                                            "with 'Welcome to Baibhav's AURA' and briefly ask how you can help today."
                                                        )
                                                    }
                                                ],
                                            }
                                        ],
                                        "turnComplete": True,
                                    }
                                }
                            )
                        )
                        continue

                    if "toolCall" in data:
                        calls = data["toolCall"].get("functionCalls", [])
                        responses = []
                        for call in calls:
                            result = await execute_voice_tool(
                                db=db,
                                tool_name=call.get("name", ""),
                                args=call.get("args", {}),
                                owner_id=owner_id,
                                mentor_id=mentor_id,
                                session_id=session_id,
                                openai_api_key=openai_api_key,
                                gemini_api_key=api_key,
                            )
                            responses.append(
                                {
                                    "id": call.get("id"),
                                    "name": call.get("name"),
                                    "response": result,
                                }
                            )
                        await gemini_ws.send(json.dumps({"toolResponse": {"functionResponses": responses}}))
                        continue

                    server_content = data.get("serverContent")
                    if not server_content:
                        continue

                    if server_content.get("interrupted"):
                        await client_ws.send_json({"type": "interrupted"})

                    if server_content.get("inputTranscription", {}).get("text"):
                        await client_ws.send_json(
                            {
                                "type": "transcript",
                                "role": "user",
                                "text": server_content["inputTranscription"]["text"],
                            }
                        )

                    if server_content.get("outputTranscription", {}).get("text"):
                        await client_ws.send_json(
                            {
                                "type": "transcript",
                                "role": "assistant",
                                "text": server_content["outputTranscription"]["text"],
                            }
                        )

                    model_turn = server_content.get("modelTurn", {})
                    for part in model_turn.get("parts", []):
                        inline = part.get("inlineData")
                        if inline and inline.get("data"):
                            await client_ws.send_json(
                                {
                                    "type": "audio_delta",
                                    "mimeType": inline.get("mimeType", "audio/pcm;rate=24000"),
                                    "data": inline["data"],
                                }
                            )

                    if server_content.get("turnComplete"):
                        await client_ws.send_json({"type": "turn_complete"})

            await asyncio.gather(client_to_gemini(), gemini_to_client())
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        try:
            await client_ws.send_json({"type": "error", "message": str(exc)})
        except Exception:
            pass
