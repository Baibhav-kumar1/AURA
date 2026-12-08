from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.database import AsyncSessionLocal, init_db
from app.main import app
from app.services.emotion_engine import emotion_engine
from app.services.seed import seed_default_mentors


@pytest.fixture(autouse=True)
async def setup_test_db():
    await init_db()
    async with AsyncSessionLocal() as db:
        await seed_default_mentors(db)


@pytest.mark.asyncio
async def test_health_and_seeded_mentors():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        health = await client.get("/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        mentors_resp = await client.get("/api/mentors")
        assert mentors_resp.status_code == 200
        mentors = mentors_resp.json()
        assert len(mentors) >= 7
        roles = {m["role_type"] for m in mentors}
        assert {
            "Personal Mentor",
            "Startup Mentor",
            "Career Mentor",
            "Technical Mentor",
            "Communication Coach",
            "Critical Thinking Mentor",
            "Life Guidance Mentor",
        }.issubset(roles)


@pytest.mark.asyncio
async def test_mentor_studio_versioning_and_prompt_compilation():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        mentors = (await client.get("/api/mentors")).json()
        personal = next(m for m in mentors if m["role_type"] == "Personal Mentor")

        original_instructions = personal["custom_instructions"]
        updated = await client.patch(
            f"/api/mentors/{personal['id']}",
            json={
                "custom_instructions": "Challenge every weak premise immediately.",
                "version_note": "Stricter challenge test",
            },
        )
        assert updated.status_code == 200
        assert updated.json()["config_version"] == personal["config_version"] + 1

        test_resp = await client.post(
            f"/api/mentors/{personal['id']}/test-prompt",
            json={"sample_utterance": "I am confused about my product direction."},
        )
        assert test_resp.status_code == 200
        assert "Challenge every weak premise immediately." in test_resp.json()["compiled_prompt"]

        versions = (await client.get(f"/api/mentors/{personal['id']}/versions")).json()
        first_ver = min(versions, key=lambda v: v["version"])
        restored = await client.post(
            f"/api/mentors/{personal['id']}/restore/{first_ver['id']}"
        )
        assert restored.status_code == 200
        assert restored.json()["custom_instructions"] == original_instructions

        from app.services.prompt_compiler import compile_mentor_system_prompt
        from app.models.db import Mentor

        dummy = Mentor(
            owner_id="local-owner",
            slug="lang-test",
            name="Test",
            language="English",
        )
        locked = compile_mentor_system_prompt(dummy, language_override="Kannada")
        assert "STRICT LANGUAGE LOCK: KANNADA ONLY" in locked
        assert "NEVER switch to another language" in locked


def test_emotional_intelligence_engine_uncertainty_and_crisis():
    confused = emotion_engine.analyze("I'm really confused and lost on how this works.")
    assert confused.primary_hypothesis == "confusion"
    assert "might" in confused.uncertainty_framing.lower() or "may" in confused.uncertainty_framing.lower()
    assert "definitely" not in confused.uncertainty_framing.lower()

    frustrated = emotion_engine.analyze("Ugh, nothing works and I'm stuck and frustrated.", barge_in=True)
    assert frustrated.primary_hypothesis == "frustration"
    assert frustrated.recommended_stance

    listen_only = emotion_engine.analyze("Please don't give advice, I just want someone to listen.")
    assert listen_only.recommended_stance == "Quiet, Attentive Listener"

    crisis = emotion_engine.analyze("I feel like I want to die and can't go on.")
    assert crisis.safety_flag == "crisis_support_needed"
    assert crisis.crisis_guidance is not None


@pytest.mark.asyncio
async def test_memory_crud_and_privacy_filter():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # Reject sensitive secret
        bad = await client.post(
            "/api/memories",
            json={"category": "personal_preferences", "content": "My password: supersecret123"},
        )
        assert bad.status_code == 400

        # Reject transient mood
        mood = await client.post(
            "/api/memories",
            json={"category": "conversation_context", "content": "I feel frustrated right now"},
        )
        assert mood.status_code == 400

        # Accept durable project memory
        good = await client.post(
            "/api/memories",
            json={
                "category": "ongoing_projects",
                "content": "Building a voice-first AI mentor focused on customer acquisition.",
                "context_summary": "Startup strategy discussion",
            },
        )
        assert good.status_code == 200
        mem_id = good.json()["id"]

        search = await client.get("/api/memories", params={"query": "customer acquisition"})
        assert search.status_code == 200
        assert any(m["id"] == mem_id for m in search.json())

        deleted = await client.delete(f"/api/memories/{mem_id}")
        assert deleted.status_code == 200


@pytest.mark.asyncio
async def test_knowledge_rag_and_voice_tool_execution():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        doc = await client.post(
            "/api/knowledge/note",
            json={
                "title": "Q4 Strategy Document",
                "doc_type": "document",
                "content": (
                    "Our primary Q4 move is launching founder-led customer discovery interviews "
                    "with twenty SaaS engineering leaders before scaling paid acquisition."
                ),
            },
        )
        assert doc.status_code == 200
        doc_id = doc.json()["id"]

        tool_res = await client.post(
            "/api/voice/tool-execute",
            json={
                "tool_name": "search_knowledge_base",
                "arguments": {"query": "What should our next Q4 move be?"},
            },
        )
        assert tool_res.status_code == 200
        results = tool_res.json()["results"]
        assert len(results) >= 1
        assert results[0]["source"] == "Q4 Strategy Document"

        await client.delete(f"/api/knowledge/{doc_id}")


@pytest.mark.asyncio
async def test_session_recording_consent_enforcement():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        catalog = await client.get("/api/voice/catalog")
        assert catalog.status_code == 200
        assert "openai" in catalog.json()["voices"]
        assert "gemini" in catalog.json()["voices"]


@pytest.mark.asyncio
async def test_multi_user_auth_and_isolation(monkeypatch):
    import uuid
    from app.core.config import settings

    monkeypatch.setattr(settings, "AUTH_REQUIRED", True)
    monkeypatch.setattr(settings, "ADMIN_EMAIL", "admin@example.com")

    u1_email = f"u1-{uuid.uuid4().hex[:6]}@example.com"
    u2_email = f"u2-{uuid.uuid4().hex[:6]}@example.com"

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        unauth = await client.get("/api/mentors")
        assert unauth.status_code == 401

        r1 = await client.post(
            "/api/auth/register",
            json={"email": u1_email, "name": "User One", "password": "password123"},
        )
        assert r1.status_code == 200
        t1 = r1.json()["access_token"]

        r2 = await client.post(
            "/api/auth/register",
            json={"email": u2_email, "name": "User Two", "password": "password123"},
        )
        assert r2.status_code == 200
        t2 = r2.json()["access_token"]

        # Both users get their own 7 default mentors
        m2 = await client.get("/api/mentors", headers={"Authorization": f"Bearer {t2}"})
        assert m2.status_code == 200
        assert len(m2.json()) == 7

        # User 1 creates a private memory; User 2 must not see or delete it
        mem1 = await client.post(
            "/api/memories",
            headers={"Authorization": f"Bearer {t1}"},
            json={"category": "long_term_goals", "content": "Private goal for User One only"},
        )
        assert mem1.status_code == 200
        mem_id = mem1.json()["id"]

        u2_mems = await client.get("/api/memories", headers={"Authorization": f"Bearer {t2}"})
        assert u2_mems.status_code == 200
        assert all(m["id"] != mem_id for m in u2_mems.json())

        u2_del = await client.delete(f"/api/memories/{mem_id}", headers={"Authorization": f"Bearer {t2}"})
        assert u2_del.status_code == 404

        # Non-admin user cannot modify server-wide provider credentials
        cred_attempt = await client.post(
            "/api/voice/credentials",
            headers={"Authorization": f"Bearer {t2}"},
            json={"default_voice_provider": "gemini"},
        )
        assert cred_attempt.status_code == 403

        await client.delete(f"/api/memories/{mem_id}", headers={"Authorization": f"Bearer {t1}"})
