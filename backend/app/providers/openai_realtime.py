from __future__ import annotations

from typing import Any, Dict, List

import httpx

from app.core.config import settings
from app.providers.base import MENTOR_VOICE_TOOLS, VOICE_CATALOG


def _resolve_openai_voice(voice_name: str) -> str:
    valid_ids = {v["id"] for v in VOICE_CATALOG["openai"]}
    if voice_name in valid_ids:
        return voice_name
    return "sage"


async def create_openai_ephemeral_session(
    api_key: str,
    instructions: str,
    voice_name: str = "sage",
    speed: float = 1.0,
) -> Dict[str, Any]:
    """
    Mints a short-lived OpenAI Realtime ephemeral client secret on the backend
    so the primary API key never leaves the server.
    """
    resolved_voice = _resolve_openai_voice(voice_name)
    clamped_speed = max(0.7, min(1.4, float(speed)))

    candidate_models: List[str] = []
    for m in [
        settings.OPENAI_REALTIME_MODEL,
        "gpt-realtime",
        "gpt-realtime-mini",
        "gpt-4o-realtime-preview-2025-06-03",
    ]:
        if m and m not in candidate_models:
            candidate_models.append(m)

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    last_status = 500
    last_detail = ""

    async with httpx.AsyncClient(timeout=20.0) as client:
        for model_id in candidate_models:
            # Try GA /v1/realtime/client_secrets first
            ga_payload = {
                "expires_after": {"anchor": "created_at", "seconds": 600},
                "session": {
                    "type": "realtime",
                    "model": model_id,
                    "instructions": instructions,
                    "tools": MENTOR_VOICE_TOOLS,
                    "audio": {
                        "input": {
                            "transcription": {"model": "gpt-4o-mini-transcribe"},
                            "turn_detection": {
                                "type": "server_vad",
                                "threshold": 0.52,
                                "prefix_padding_ms": 300,
                                "silence_duration_ms": 550,
                                "create_response": True,
                                "interrupt_response": True,
                            },
                        },
                        "output": {
                            "voice": resolved_voice,
                            "speed": clamped_speed,
                        },
                    },
                },
            }

            resp = await client.post(
                "https://api.openai.com/v1/realtime/client_secrets",
                headers=headers,
                json=ga_payload,
            )
            if resp.status_code in (200, 201):
                data = resp.json()
                client_secret = data.get("value") or data.get("client_secret", {}).get("value")
                if client_secret:
                    return {
                        "provider": "openai",
                        "transport": "webrtc",
                        "model": model_id,
                        "voice": resolved_voice,
                        "client_secret": client_secret,
                        "webrtc_url": "https://api.openai.com/v1/realtime/calls",
                        "session_config": ga_payload["session"],
                    }

            last_status = resp.status_code
            last_detail = resp.text

            if "model_not_found" in last_detail:
                continue

            # Fallback to beta /v1/realtime/sessions shape
            beta_payload = {
                "model": model_id,
                "voice": resolved_voice,
                "instructions": instructions,
                "modalities": ["audio", "text"],
                "input_audio_transcription": {"model": "whisper-1"},
                "turn_detection": {
                    "type": "server_vad",
                    "threshold": 0.52,
                    "prefix_padding_ms": 300,
                    "silence_duration_ms": 550,
                },
                "tools": MENTOR_VOICE_TOOLS,
            }
            beta_resp = await client.post(
                "https://api.openai.com/v1/realtime/sessions",
                headers=headers,
                json=beta_payload,
            )
            if beta_resp.status_code in (200, 201):
                beta_data = beta_resp.json()
                secret = beta_data.get("client_secret", {}).get("value")
                if secret:
                    return {
                        "provider": "openai",
                        "transport": "webrtc",
                        "model": model_id,
                        "voice": resolved_voice,
                        "client_secret": secret,
                        "webrtc_url": f"https://api.openai.com/v1/realtime?model={model_id}",
                        "session_config": beta_payload,
                    }
            last_status = beta_resp.status_code
            last_detail = beta_resp.text or last_detail

        raise RuntimeError(
            f"OpenAI Realtime session creation failed ({last_status}): {last_detail[:400]}"
        )
