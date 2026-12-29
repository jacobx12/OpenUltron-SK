"""PC 1.4.0, plan point B: the reply language mirrors the conversation.
The target is the language of the user's LAST message; the Slovak
setting is only the default for messages whose language cannot be told.
An English message gets an English answer even with
ULTRON_REPLY_LANGUAGE=Slovak, the guard is enforced on the local, cloud
and streamed paths, and a model's English "I cannot understand your
request…" phrase never reaches the user when the target is Slovak."""

from __future__ import annotations

import pytest

from ultron.server import assistant_tools, ultron_brain as b

ENGLISH = (
    "I couldn't work out what you meant by that, and I don't know how to "
    "help you with this right now, so could you say it another way please"
)
SLOVAK = (
    "Rozumiem, pozriem sa na to a dám ti vedieť, čo som zistil, hneď ako "
    "to budem mať hotové, ďakujem za trpezlivosť"
)
CANNOT = "I cannot understand your request. Please repeat it more clearly."
SK_QUESTION = "povedz mi niečo o histórii Bratislavy a ako sa tam žilo"
EN_QUESTION = "tell me something about the history of Bratislava and how people lived there"
SK_ANSWER = (
    "Bratislava je hlavné mesto Slovenska a leží na Dunaji, má bohatú "
    "históriu a staré mesto, ktoré je veľmi pekné a plné pamiatok."
)


@pytest.fixture(autouse=True)
def _slovak_switch_on(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ULTRON_REPLY_LANGUAGE", "Slovak")


# -- detection and target ---------------------------------------------------


def test_detector_reads_the_message_language() -> None:
    assert b._detect_language(SK_QUESTION) == "sk"
    assert b._detect_language(EN_QUESTION) == "en"
    assert b._detect_language("ok") is None


def test_target_mirrors_the_last_message() -> None:
    assert b._target_language(SK_QUESTION) == "sk"
    # English wins over the Slovak switch: the switch is a UI/default
    # setting, not an order to ignore the user's language.
    assert b._target_language(EN_QUESTION) == "en"


def test_target_defaults_to_slovak_when_unclear() -> None:
    assert b._target_language("ok") == "sk"
    assert b._target_language("") == "sk"


def test_guard_prompt_names_the_target_language() -> None:
    assert "English" in b._guard_prompt("en")
    assert "Slovak" in b._guard_prompt("sk")


def test_language_retry_check_is_both_ways() -> None:
    assert b._needs_language_retry(ENGLISH, "sk") is True
    assert b._needs_language_retry(SLOVAK, "en") is True
    assert b._needs_language_retry(SLOVAK, "sk") is False
    assert b._needs_language_retry(ENGLISH, "en") is False
    assert b._needs_language_retry(CANNOT, "sk") is True
    assert b._needs_language_retry(CANNOT, "en") is False


# -- the local (Ollama) path -------------------------------------------------


class _Resp:
    def __init__(self, content: str) -> None:
        self._content = content

    def raise_for_status(self) -> None:
        pass

    def json(self) -> dict:
        return {"message": {"content": self._content}}


def _script_local(monkeypatch, answers: list[str]) -> list[dict]:
    calls: list[dict] = []

    def fake_post(url, json=None, timeout=None):  # noqa: A002 - httpx's own name
        calls.append(json)
        return _Resp(answers[min(len(calls) - 1, len(answers) - 1)])

    monkeypatch.setattr(b.httpx, "post", fake_post)
    return calls


def test_local_retry_mirrors_an_english_question(monkeypatch) -> None:
    calls = _script_local(monkeypatch, [SLOVAK, ENGLISH])
    out = b._local([{"role": "user", "content": EN_QUESTION}])
    assert out["content"] == ENGLISH
    assert len(calls) == 2
    assert calls[1]["messages"][-1] == {"role": "user", "content": b._EN_REMINDER}


def test_local_retry_still_covers_a_slovak_question(monkeypatch) -> None:
    calls = _script_local(monkeypatch, [ENGLISH, SLOVAK])
    out = b._local([{"role": "user", "content": SK_QUESTION}])
    assert out["content"] == SLOVAK
    assert calls[1]["messages"][-1] == {"role": "user", "content": b._SK_REMINDER}


def test_the_cannot_phrase_never_reaches_the_user_in_slovak(monkeypatch) -> None:
    _script_local(monkeypatch, [CANNOT, CANNOT])  # even the retry repeats it
    out = b._local([{"role": "user", "content": "dnes je utorok, niečo nové?"}])
    assert out["content"] == b._CODE_FALLBACK["sk"]
    assert "cannot understand" not in out["content"]


# -- the cloud path -----------------------------------------------------------


def test_cloud_retry_mirrors_an_english_question(monkeypatch) -> None:
    seen: dict = {}

    class R:
        def raise_for_status(self) -> None:
            pass

        def json(self) -> dict:
            return {"choices": [{"message": {"role": "assistant", "content": ENGLISH}}]}

    def fake_post(url, json=None, headers=None, timeout=None):  # noqa: A002
        seen.update(json=json)
        return R()

    monkeypatch.setattr(b.httpx, "post", fake_post)
    message = {"role": "assistant", "content": SLOVAK}
    body = {"messages": [{"role": "user", "content": EN_QUESTION}]}
    out = b._language_retry_cloud("https://x/v1/chat/completions", {}, body, message)
    assert out["content"] == ENGLISH
    assert seen["json"]["messages"][-1] == {"role": "user", "content": b._EN_REMINDER}


# -- the streamed reply loop ---------------------------------------------------


@pytest.fixture
def loop_rig(monkeypatch):
    monkeypatch.setattr(b, "_instant", lambda *a, **k: None)
    monkeypatch.setattr(b, "_prefetch", lambda *a, **k: None)
    monkeypatch.setattr(b, "desktop_control_enabled", lambda: False)
    monkeypatch.setattr(assistant_tools, "memory_facts", lambda: [])
    b._DRAFTS.clear()
    b._FINAL.clear()


def _ask(said: str) -> str:
    items = list(b.reply_events("t", [{"role": "user", "content": said}]))
    return "".join(i for i in items if isinstance(i, str))


def test_streamed_english_answer_to_a_slovak_question_is_retried(
    loop_rig, monkeypatch
) -> None:
    rounds = {"n": 0}

    def chat_stream(convo, *_a, **_k):
        rounds["n"] += 1
        text = ENGLISH if rounds["n"] == 1 else SK_ANSWER
        yield text
        return {"content": text, "tool_calls": None}

    monkeypatch.setattr(b, "_chat_stream", chat_stream)
    out = _ask(SK_QUESTION)
    assert rounds["n"] == 2  # exactly one language retry
    assert out.strip() == SK_ANSWER
    assert ENGLISH not in out


def test_streamed_cannot_phrase_becomes_a_slovak_code_sentence(
    loop_rig, monkeypatch
) -> None:
    def chat_stream(convo, *_a, **_k):
        yield CANNOT
        return {"content": CANNOT, "tool_calls": None}

    monkeypatch.setattr(b, "_chat_stream", chat_stream)
    out = _ask("vysvetli mi prosím, ako funguje tento program a čo robí")
    assert "cannot understand" not in out.lower()
    assert out.strip() == b._CODE_FALLBACK["sk"]
