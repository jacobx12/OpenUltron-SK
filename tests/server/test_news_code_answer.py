"""PC 1.4.0, plan point A: news answers are composed by code, not by a
model. The final text is built from the web_search results alone (title
+ source + date, only the fields a result carries); the model never
rewrites or extends it, an empty search is a plain code sentence with
no invented event, and an earlier (possibly invented) answer in the
history is never a source for a new news answer."""

from __future__ import annotations

import pytest

from ultron.server import assistant_tools, ultron_brain as ub

HITS = [
    {
        "title": "Slovensko vyhralo nad Českom 3:1",
        "link": "https://sport.example.sk/hokej",
        "snippet": "TENTO DODATOK SA V ODPOVEDI NESMIE OBJAVIŤ",
    },
    {
        "title": "Na severe Slovenska sneží",
        "link": "https://www.pocasie.example.sk/dnes",
        "snippet": "ANI TENTO DODATOK NIE",
    },
]


@pytest.fixture
def rig(monkeypatch):
    """reply_events with the model booby-trapped: a news ask must never
    reach it. Returns the list of search queries that ran."""
    searches: list[str] = []

    def fake_search(query):
        searches.append(query)
        return HITS

    monkeypatch.setattr(ub, "web_search", fake_search)
    monkeypatch.setattr(ub, "_instant", lambda *a, **k: None)

    def no_model(*a, **k):
        raise AssertionError("a news ask must not reach the model")

    monkeypatch.setattr(ub, "_chat_stream", no_model)
    monkeypatch.setattr(assistant_tools, "memory_facts", lambda: [])
    ub._DRAFTS.clear()
    ub._FINAL.clear()
    return searches


def _ask(messages) -> str:
    items = list(ub.reply_events("t", messages))
    return "".join(i for i in items if isinstance(i, str))


def test_news_answer_contains_only_the_search_results(rig):
    out = _ask([{"role": "user", "content": "najnovšie správy"}])
    assert rig  # a fresh search really ran
    for hit in HITS:
        assert hit["title"] in out
    assert "sport.example.sk" in out  # source = the link's host
    assert "pocasie.example.sk" in out
    # Nothing beyond title + source: no snippets, no invented events.
    assert "DODATOK" not in out
    assert "Havan" not in out and "F-35" not in out


def test_news_answer_is_in_the_users_language(rig):
    out = _ask([{"role": "user", "content": "latest news"}])
    assert out.startswith(ub._NEWS_INTRO["en"])


def test_empty_news_search_invents_no_event(rig, monkeypatch):
    monkeypatch.setattr(ub, "web_search", lambda q: [])
    out = _ask([{"role": "user", "content": "čo je nové vo svete"}])
    assert out == ub._NEWS_EMPTY["sk"]
    assert "Havan" not in out and "útok" not in out


def test_history_is_never_a_source_for_news(rig, monkeypatch):
    """The live failure: an invented story in the history grew with every
    follow-up. A new news ask searches fresh and, finding nothing, says
    only that — the invented story is not repeated."""
    calls: list[str] = []

    def empty_search(query):
        calls.append(query)
        return []

    monkeypatch.setattr(ub, "web_search", empty_search)
    messages = [
        {"role": "user", "content": "prečítaj čo je nové USA a Cuba najnovšie"},
        {
            "role": "assistant",
            "content": (
                "Spojené štáty zaútočili leteckými údermi na havanský "
                "prístav a nasadili F-35."
            ),
        },
        {"role": "user", "content": "čo je nové o Kube dnes"},
    ]
    out = _ask(messages)
    assert calls  # the new ask searched again, fresh
    assert out == ub._NEWS_EMPTY["sk"]
    assert "havanský" not in out and "F-35" not in out and "údermi" not in out
