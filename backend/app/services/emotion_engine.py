from __future__ import annotations

import re
from typing import Dict, List, Optional

from app.models.schemas import EmotionAnalysisResponse, EmotionSignalEstimate


CRISIS_PATTERNS = [
    r"\b(kill myself|end my life|want to die|suicide|suicidal|self[- ]harm|hurt myself|no reason to live)\b",
    r"\b(can't go on|cannot go on|better off dead)\b",
]

SIGNAL_LEXICON: Dict[str, List[str]] = {
    "frustration": [
        "frustrated", "annoying", "stuck", "broken", "nothing works", "fed up",
        "tired of", "why won't", "makes no sense", "wasting time", "ugh", "hate this",
    ],
    "confusion": [
        "confused", "don't understand", "doesn't make sense", "lost", "unclear",
        "wait what", "how does", "not following", "mixed up", "over my head",
    ],
    "excitement": [
        "excited", "amazing", "love this", "breakthrough", "can't wait", "awesome",
        "pumped", "huge idea", "let's build", "fired up", "thrilled",
    ],
    "stress": [
        "stressed", "deadline", "pressure", "anxious", "panic", "too much",
        "running out of time", "burned out", "burnt out", "tense",
    ],
    "disappointment": [
        "disappointed", "let down", "failed", "didn't work", "rejected",
        "missed", "regret", "fell short", "underwhelming",
    ],
    "confidence": [
        "confident", "ready", "clear on", "solid plan", "figured it out",
        "proud", "feels right", "convinced",
    ],
    "uncertainty": [
        "not sure", "maybe", "hesitant", "torn between", "doubt", "unsure",
        "don't know if", "second guessing", "what if",
    ],
    "sadness": [
        "sad", "down", "lonely", "hopeless", "heavy", "crying", "hurt", "empty",
    ],
    "motivation": [
        "motivated", "determined", "committed", "focused", "ready to start",
        "let's do this", "want to improve", "driven",
    ],
    "curiosity": [
        "curious", "wonder", "how would", "tell me more", "interesting",
        "why does", "explore", "what happens if",
    ],
    "overwhelm": [
        "overwhelmed", "drowning", "too many things", "can't focus", "everything at once",
        "paralyzed", "swamped", "spinning",
    ],
}

INTENT_PATTERNS: Dict[str, List[str]] = {
    "listen_only": [
        "just listen", "need to vent", "just want someone to listen",
        "don't need advice", "just hear me out",
    ],
    "advice": [
        "what should i do", "i want advice", "recommend", "suggest", "next move",
        "how should i handle",
    ],
    "understand": [
        "help me understand", "explain", "break down", "clarify", "why does",
    ],
    "challenge": [
        "challenge my thinking", "poke holes", "critique", "devil's advocate",
        "stress test", "tell me if i'm wrong",
    ],
    "teach": [
        "teach me", "walk me through", "learn about", "how does it work",
    ],
}

ADAPTATION_PLAYBOOK: Dict[str, Dict[str, object]] = {
    "confusion": {
        "stance": "Clarifying & Unhurried",
        "rules": [
            "Slow down pacing and simplify the mental model into one core idea at a time.",
            "Avoid jargon; use a concrete everyday analogy.",
            "Explicitly check understanding before moving forward ('Does that framing click so far?').",
        ],
        "framing": "It sounds like parts of this might feel murky right now — am I picking up on that accurately?",
    },
    "frustration": {
        "stance": "Steady, De-escalating & Practical",
        "rules": [
            "Acknowledge the friction without empty cheerleading.",
            "Do not overwhelm with a long checklist; isolate the single sharpest obstacle first.",
            "Ask what specifically has felt most blocking so far.",
        ],
        "framing": "It sounds like this has been genuinely frustrating to deal with. Is that fair to say?",
    },
    "excitement": {
        "stance": "Energized & Grounding",
        "rules": [
            "Match the user's constructive energy while staying intellectually honest.",
            "Help channel the enthusiasm into concrete next steps, risks to watch, and a first test.",
        ],
        "framing": "You sound genuinely energized about this direction — want to channel that into a concrete next move?",
    },
    "disappointment": {
        "stance": "Non-Judgmental & Reflective",
        "rules": [
            "Listen first without rushing into silver linings or forced motivation.",
            "Create space for the user to unpack what happened before analyzing lessons.",
        ],
        "framing": "That sounds like it may have been disappointing. Take your time — what part hit hardest?",
    },
    "overwhelm": {
        "stance": "Grounding & Scoped",
        "rules": [
            "Keep spoken sentences short and calm.",
            "Help the user shrink the scope to one manageable decision right now.",
            "Respect pauses and offer to slow down or take one thing off the table.",
        ],
        "framing": "It sounds like a lot may be landing on you at once. Want to narrow this down to just one piece right now?",
    },
    "stress": {
        "stance": "Calm & Prioritizing",
        "rules": [
            "Lower conversational intensity; avoid adding urgency.",
            "Separate what is urgent from what is actually important.",
        ],
        "framing": "It sounds like you might be carrying a lot of pressure around this — am I reading that right?",
    },
    "sadness": {
        "stance": "Gentle, Respectful & Honest",
        "rules": [
            "Stay present and respectful without pretending to have human feelings.",
            "Never force optimism or dismiss the feeling.",
            "Encourage real human connection or professional support if distress is persistent.",
        ],
        "framing": "It sounds like things may feel heavy right now. Would you prefer to just talk it through without jumping into problem-solving?",
    },
    "uncertainty": {
        "stance": "Clarifying & Socratic",
        "rules": [
            "Normalize ambiguity without making decisions for the user.",
            "Surface the 1–2 missing pieces of information or competing values causing the hesitation.",
        ],
        "framing": "It sounds like you might be weighing a few competing tradeoffs — what feels most uncertain?",
    },
    "curiosity": {
        "stance": "Exploratory & Engaging",
        "rules": [
            "Lean into inquiry, share a crisp insight, and invite follow-up exploration.",
        ],
        "framing": "I hear a lot of curiosity here — which angle do you want to pull on first?",
    },
    "motivation": {
        "stance": "Focused & Action-Oriented",
        "rules": [
            "Convert momentum into clear commitments and realistic milestones.",
        ],
        "framing": "It sounds like you have real momentum right now — let's lock in the highest-leverage first step.",
    },
    "confidence": {
        "stance": "Constructive & Stress-Testing",
        "rules": [
            "Respect clarity while gently testing blind spots if mentoring approach calls for challenge.",
        ],
        "framing": "You sound pretty clear on this direction — want me to pressure-test the assumptions with you?",
    },
}


class EmotionalIntelligenceEngine:
    """
    Infers uncertain, contextual emotional signals from language, dialogue context,
    and optional consented speech-pattern telemetry. Never treats signals as objective
    clinical or factual diagnoses.
    """

    @staticmethod
    def detect_intent(utterance: str) -> str:
        lower = utterance.lower()
        for intent, phrases in INTENT_PATTERNS.items():
            if any(phrase in lower for phrase in phrases):
                return intent
        if "?" in utterance:
            return "understand"
        return "dialogue"

    @staticmethod
    def check_crisis(utterance: str) -> Optional[str]:
        lower = utterance.lower()
        for pattern in CRISIS_PATTERNS:
            if re.search(pattern, lower):
                return (
                    "If you are feeling overwhelmed or having thoughts of harming yourself, "
                    "please pause here and reach out to someone who can genuinely be there with you—"
                    "a trusted person in your life, a mental health professional, or local emergency "
                    "services (in the US/Canada call or text 988; in India call Tele-MANAS at 14416 or 1800-891-4416; "
                    "in the UK call 111; or contact your local emergency number). "
                    "I am an AI mentor and cannot replace real human care in a crisis."
                )
        return None

    def analyze(
        self,
        utterance: str,
        history: Optional[List[Dict[str, str]]] = None,
        speech_rate_wpm: Optional[float] = None,
        pause_count: Optional[int] = None,
        barge_in: bool = False,
        voice_signals_consented: bool = False,
    ) -> EmotionAnalysisResponse:
        lower = utterance.lower().strip()
        crisis_guidance = self.check_crisis(utterance)
        intent = self.detect_intent(utterance)

        scores: Dict[str, float] = {}
        reasons: Dict[str, List[str]] = {}

        for signal, cues in SIGNAL_LEXICON.items():
            hits = [cue for cue in cues if cue in lower]
            if hits:
                scores[signal] = min(0.75, 0.32 + 0.14 * len(hits))
                reasons[signal] = [f"phrasing matched '{h}'" for h in hits[:2]]

        # Contextual speech pattern cues (treated strictly as uncertain secondary hints)
        if voice_signals_consented:
            if speech_rate_wpm is not None:
                if speech_rate_wpm > 165:
                    scores["stress"] = max(scores.get("stress", 0.0), 0.35)
                    scores["excitement"] = max(scores.get("excitement", 0.0), 0.30)
                    reasons.setdefault("stress", []).append("rapid speech cadence")
                elif speech_rate_wpm < 95 and len(lower.split()) > 5:
                    scores["uncertainty"] = max(scores.get("uncertainty", 0.0), 0.30)
                    reasons.setdefault("uncertainty", []).append("measured/slow cadence")

            if pause_count is not None and pause_count >= 3:
                scores["uncertainty"] = min(0.72, scores.get("uncertainty", 0.15) + 0.22)
                reasons.setdefault("uncertainty", []).append("frequent thinking pauses")

        if barge_in:
            scores["frustration"] = min(0.72, scores.get("frustration", 0.12) + 0.18)
            scores["curiosity"] = min(0.72, scores.get("curiosity", 0.12) + 0.15)
            reasons.setdefault("frustration", []).append("interrupted mid-turn")

        # Incomplete sentences or trailing ellipses
        if lower.endswith("...") or re.search(r"\b(i mean|wait|actually|no,)\b", lower):
            scores["uncertainty"] = min(0.7, scores.get("uncertainty", 0.15) + 0.18)
            reasons.setdefault("uncertainty", []).append("self-correction or open phrasing")

        ranked = sorted(scores.items(), key=lambda x: x[1], reverse=True)
        estimates: List[EmotionSignalEstimate] = [
            EmotionSignalEstimate(
                signal=sig,
                likelihood=round(val, 2),
                evidence="; ".join(reasons.get(sig, ["conversational context"])),
            )
            for sig, val in ranked[:4]
        ]

        primary = ranked[0][0] if ranked else None
        top_score = ranked[0][1] if ranked else 0.0
        confidence_level = "moderate" if top_score >= 0.52 else "low"

        if intent == "listen_only":
            stance = "Quiet, Attentive Listener"
            rules = [
                "The user explicitly asked to be heard rather than advised.",
                "Reflect briefly without problem-solving or giving unsolicited recommendations.",
            ]
            framing = "I hear you — I'm here to listen. Go ahead and share as much or as little as you want."
        elif primary and primary in ADAPTATION_PLAYBOOK:
            pb = ADAPTATION_PLAYBOOK[primary]
            stance = str(pb["stance"])
            rules = list(pb["rules"])  # type: ignore[arg-type]
            framing = str(pb["framing"])
        else:
            stance = "Balanced & Curious"
            rules = [
                "Understand context before offering recommendations.",
                "Keep tone natural, conversational, and respectful of pacing.",
            ]
            framing = "I'm following along — tell me a bit more about what's on your mind."

        if intent == "challenge":
            rules.append("User invited challenge: stress-test assumptions honestly and respectfully.")
        elif intent == "advice":
            rules.append("User asked for advice: verify key constraints in 1 question if ambiguous, then offer grounded options.")

        return EmotionAnalysisResponse(
            primary_hypothesis=primary,
            confidence_level=confidence_level,
            signals=estimates,
            uncertainty_framing=framing,
            recommended_stance=stance,
            response_adaptation_rules=rules,
            safety_flag="crisis_support_needed" if crisis_guidance else None,
            crisis_guidance=crisis_guidance,
        )


emotion_engine = EmotionalIntelligenceEngine()
