from __future__ import annotations

import hashlib
import math
import re
from typing import List

import httpx
import numpy as np

from app.core.config import settings


LOCAL_EMBEDDING_DIM = 384


def _local_deterministic_embedding(text: str, dim: int = LOCAL_EMBEDDING_DIM) -> List[float]:
    """
    Deterministic, zero-dependency semantic-hash embedding (word + character trigram projection).
    Provides reliable local cosine similarity when external embedding keys are not configured.
    """
    vec = np.zeros(dim, dtype=np.float32)
    cleaned = re.sub(r"\s+", " ", text.lower()).strip()
    if not cleaned:
        return vec.tolist()

    tokens = re.findall(r"[a-z0-9']+", cleaned)
    features: List[tuple[str, float]] = []
    for tok in tokens:
        features.append((f"w:{tok}", 1.5))
        if len(tok) >= 3:
            for i in range(len(tok) - 2):
                features.append((f"c:{tok[i:i+3]}", 0.6))
    for i in range(len(tokens) - 1):
        features.append((f"b:{tokens[i]}_{tokens[i+1]}", 1.2))

    for feat, weight in features:
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "little") % dim
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign * weight

    norm = float(np.linalg.norm(vec))
    if norm > 0:
        vec /= norm
    return vec.astype(float).tolist()


def cosine_similarity(a: List[float], b: List[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    va = np.asarray(a, dtype=np.float32)
    vb = np.asarray(b, dtype=np.float32)
    denom = float(np.linalg.norm(va) * np.linalg.norm(vb))
    if denom == 0.0:
        return 0.0
    sim = float(np.dot(va, vb) / denom)
    return 0.0 if math.isnan(sim) else sim


async def generate_embedding(
    text: str,
    openai_api_key: str = "",
    gemini_api_key: str = "",
) -> List[float]:
    """
    Generates an embedding using OpenAI or Gemini when configured, falling back cleanly
    to the deterministic local embedding so search never breaks offline.
    """
    snippet = text[:8000]
    if openai_api_key:
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.post(
                    "https://api.openai.com/v1/embeddings",
                    headers={"Authorization": f"Bearer {openai_api_key}"},
                    json={"model": settings.OPENAI_EMBEDDING_MODEL, "input": snippet},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    return data["data"][0]["embedding"]
        except Exception:
            pass

    if gemini_api_key:
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{settings.GEMINI_EMBEDDING_MODEL}:embedContent",
                    params={"key": gemini_api_key},
                    json={"content": {"parts": [{"text": snippet}]}},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    values = data.get("embedding", {}).get("values")
                    if values:
                        return values
        except Exception:
            pass

    return _local_deterministic_embedding(snippet)
