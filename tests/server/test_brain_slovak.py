"""Slovak answers, enforced (PC 1.2.2): with ULTRON_REPLY_LANGUAGE=Slovak the
brain's guard prompt orders Slovak only, and an answer that still comes out
mostly English is asked for once more with a Slovak reminder — one retry,
then whatever there is stands. Detection must stay conservative: short
answers, Slovak text and tool calls never trigger it."""

from __future__ import annotations

import httpx
import pytest

from ultron.server import ultron_brain as b

ENGLISH = (
    "I couldn't work out what you meant by that, and I don't know how to "
    "help you with this right now, so could you say it another way please"
)
SLOVAK = (
    "Rozumiem, pozriem sa na to a dám ti vedieť, čo som zistil, hneď ako "
    "to budem mať hotové, ďakujem za trpezlivosť"
)


@pytest.fixture(autouse=True)
def _slovak_on(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ULTRON_REPLY_LANGUAGE", "Slovak")


def test_detector_flags_plain_english() -> None:
    assert b._looks_english(ENGLISH) is True
    assert b._needs_slovak_retry(ENGLISH) is True


def test_detector_leaves_slovak_alone() -> None:
    assert b._looks_english(SLOVAK) is False
    assert b._needs_slovak_retry(SLOVAK) is False


def test_detector_is_off_without_the_setting(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ULTRON_REPLY_LANGUAGE")
    assert b._needs_slovak_retry(ENGLISH) is False


def test_detector_ignores_short_answers_and_code() -> None:
    assert b._needs_slovak_retry("Yes, done.") is False
    assert b._needs_slovak_retry("pip install httpx and run the server now") is False


class _Resp:
    def __init__(self, content: str) -> None:
        self._content = content

    def raise_for_status(self) -> None:
        pass

    def json(self) -> dict:
        return {"message": {"content": self._content}}


def test_local_model_is_asked_once_more_in_slovak(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[dict] = []

    def fake_post(url, json=None, timeout=None):  # noqa: A002 - httpx's own name
        calls.append(json)
        return _Resp(ENGLISH if len(calls) == 1 else SLOVAK)

    monkeypatch.setattr(b.httpx, "post", fake_post)
    out = b._local([{"role": "user", "content": "čo je nové?"}])
    assert out["content"] == SLOVAK
    assert len(calls) == 2  # exactly one retry
    assert calls[1]["messages"][-1] == {"role": "user", "content": b._SK_REMINDER}


def test_local_keeps_the_first_answer_when_the_retry_fails(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls = {"n": 0}

    def fake_post(url, json=None, timeout=None):  # noqa: A002
        calls["n"] += 1
        if calls["n"] == 1:
            return _Resp(ENGLISH)
        raise httpx.ConnectError("down", request=httpx.Request("POST", url))

    monkeypatch.setattr(b.httpx, "post", fake_post)
    out = b._local([{"role": "user", "content": "čo je nové?"}])
    assert out["content"] == ENGLISH  # the first answer stands


def test_local_slovak_answer_is_not_retried(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = {"n": 0}

    def fake_post(url, json=None, timeout=None):  # noqa: A002
        calls["n"] += 1
        return _Resp(SLOVAK)

    monkeypatch.setattr(b.httpx, "post", fake_post)
    out = b._local([{"role": "user", "content": "čo je nové?"}])
    assert out["content"] == SLOVAK
    assert calls["n"] == 1


def test_cloud_retry_replaces_an_english_answer(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict = {}

    class R:
        def raise_for_status(self) -> None:
            pass

        def json(self) -> dict:
            return {"choices": [{"message": {"role": "assistant", "content": SLOVAK}}]}

    def fake_post(url, json=None, headers=None, timeout=None):  # noqa: A002
        seen.update(url=url, json=json)
        return R()

    monkeypatch.setattr(b.httpx, "post", fake_post)
    message = {"role": "assistant", "content": ENGLISH}
    body = {"messages": [{"role": "user", "content": "čo je nové?"}]}
    out = b._slovak_retry_cloud("https://x/v1/chat/completions", {}, body, message)
    assert out["content"] == SLOVAK
    assert seen["json"]["messages"][-1] == {"role": "user", "content": b._SK_REMINDER}


def test_cloud_retry_never_touches_tool_calls(monkeypatch: pytest.MonkeyPatch) -> None:
    def boom(*a, **k):
        raise AssertionError("must not be called for a tool call")

    monkeypatch.setattr(b.httpx, "post", boom)
    message = {"role": "assistant", "content": ENGLISH, "tool_calls": [{"id": "1"}]}
    out = b._slovak_retry_cloud("https://x", {}, {"messages": []}, message)
    assert out is message
