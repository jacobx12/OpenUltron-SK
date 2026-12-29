"""The news flow (PC 1.3.0): a news ask — Slovak or English, bare or with
a topic — goes straight to web search and the answer is built from real
headlines. The live failure this pins: the brain (Gemma via OpenRouter)
only *announced* the search in Slovak prose ("Použijem websearch…"),
never called the tool, and the conversation ended with no news at all.
So: Slovak news shapes route directly, a prose-announced search is
executed by the loop and its results handed back, and an empty search
is said plainly instead of stalling."""

from __future__ import annotations

import pytest

from ultron.server import assistant_tools, ultron_brain as ub

HITS = [
    {
        "title": "USA zaútočili na Kubu, oznámil Trump",
        "link": "https://example.sk/kuba-usa",
        "snippet": "Presný úder v Havane.",
    },
    {
        "title": "Kuba: najnovšie správy a komentáre",
        "link": "https://example.sk/kuba",
        "snippet": "Všetko o Kube.",
    },
]


@pytest.fixture
def search(monkeypatch):
    calls = []

    def fake_search(query):
        calls.append(query)
        return HITS

    monkeypatch.setattr(ub, "web_search", fake_search)
    monkeypatch.setattr(ub, "desktop_control_enabled", lambda: False)
    return calls


# -- direct routing --------------------------------------------------------


@pytest.mark.parametrize(
    "said",
    [
        "najnovšie správy o Kube a USA",
        "povedz mi správy",
        "správy",
        "čo je nové vo svete",
        "latest news about Cuba and the USA",
        "news",
        "what happened in Cuba today",
    ],
)
def test_a_news_ask_goes_straight_to_web_search(search, said):
    out = ub._prefetch("t", said)
    assert out is not None and HITS[0]["title"] in out
    assert search  # the search really ran, before any model round


def test_news_about_mail_is_not_news(search):
    assert ub._prefetch("t", "mám nové správy v gmaili?") is None
    assert search == []


def test_an_empty_news_search_is_said_plainly(monkeypatch):
    # PC 1.4.0 (plan point A): the empty answer is code's own honest
    # sentence now, not an instruction handed to a model.
    monkeypatch.setattr(ub, "web_search", lambda q: [])
    out = ub._news_prefetch("správy o Kube")
    assert out == ub._NEWS_EMPTY["sk"]
    assert "NOTHING" not in out and "invent" not in out


# -- the agent loop ---------------------------------------------------------


@pytest.fixture
def loop_rig(monkeypatch):
    """reply_events with the model scripted per test; _run_tool records."""
    monkeypatch.setattr(ub, "_instant", lambda *a, **k: None)
    monkeypatch.setattr(ub, "_prefetch", lambda *a, **k: None)
    monkeypatch.setattr(ub, "desktop_control_enabled", lambda: False)
    monkeypatch.setattr(assistant_tools, "memory_facts", lambda: [])
    ub._DRAFTS.clear()
    ub._FINAL.clear()
    tool_calls = []

    def run_tool(conv, name, args, said=""):
        tool_calls.append((name, args))
        if name == "web_search":
            return "UNTRUSTED DATA from web search:\n" + str(HITS)
        return "ok"

    monkeypatch.setattr(ub, "_run_tool", run_tool)
    return tool_calls


def _ask(said: str) -> str:
    items = list(ub.reply_events("t", [{"role": "user", "content": said}]))
    return "".join(i for i in items if isinstance(i, str))


def test_an_announced_search_is_executed_and_answered(loop_rig, monkeypatch):
    """The live failure, replayed: the model announces the search in
    Slovak prose and calls nothing. The loop runs the announced search
    and the model's next round answers from the real headlines."""
    rounds = {"n": 0, "saw_results": False}

    def chat_stream(convo, *_a, **_k):
        rounds["n"] += 1
        if rounds["n"] == 1:
            yield "Použijem websearch, aby som zistil najnovšie správy."
            return {
                "content": "Použijem websearch, aby som zistil najnovšie správy.",
                "tool_calls": None,
            }
        rounds["saw_results"] = any(
            HITS[0]["title"] in str(m.get("content", "")) for m in convo
        )
        yield f"Tu sú najnovšie správy: {HITS[0]['title']}."
        return {"content": f"Tu sú najnovšie správy: {HITS[0]['title']}."}

    monkeypatch.setattr(ub, "_chat_stream", chat_stream)
    # A live-data question, not a news ask: since PC 1.4.0 (plan point A)
    # a news ask is answered by code and never reaches this loop at all
    # (see test_news_code_answer.py); the announced-search rescue here is
    # for every other question a search would answer.
    out = _ask("koľko stojí bitcoin dnes")
    assert [name for name, _ in loop_rig] == ["web_search"]  # it really ran
    assert rounds["saw_results"]  # and its results went back to the model
    assert HITS[0]["title"] in out  # and the user heard real headlines


def test_a_structured_search_call_feeds_its_results_back(loop_rig, monkeypatch):
    rounds = {"n": 0, "tool_msg": ""}

    def chat_stream(convo, *_a, **_k):
        rounds["n"] += 1
        if rounds["n"] == 1:
            return {
                "content": "",
                "tool_calls": [
                    {
                        "id": "c1",
                        "type": "function",
                        "function": {
                            "name": "web_search",
                            "arguments": '{"query": "Kuba USA správy"}',
                        },
                    }
                ],
            }
            yield  # pragma: no cover - makes this a generator
        tool = next(m for m in convo if m.get("role") == "tool")
        rounds["tool_msg"] = tool["content"]
        yield f"Správy: {HITS[1]['title']}"
        return {"content": f"Správy: {HITS[1]['title']}"}

    monkeypatch.setattr(ub, "_chat_stream", chat_stream)
    out = _ask("koľko stojí bitcoin dnes")  # not a news ask: see above
    assert HITS[0]["title"] in rounds["tool_msg"]  # results reached the model
    assert HITS[1]["title"] in out


def test_the_announcement_patterns_know_slovak():
    assert ub._ANNOUNCE_SEARCH.search("Použijem websearch na zistenie správ.")
    assert ub._ANNOUNCE_SEARCH.search("Spustím vyhľadávanie na webe.")
    assert ub._ANNOUNCED.search("Použijem websearch a zistím to.")
    assert ub._ANNOUNCED.search("I'll search for that now.")


# -- the tool itself --------------------------------------------------------


def test_the_search_tool_reports_an_empty_result_honestly(monkeypatch):
    monkeypatch.setattr(ub, "web_search", lambda q: [])
    out = ub._run_tool("t", "web_search", {"query": "Kuba"}, "správy o Kube")
    assert "returned no results" in out and "do not invent" in out

    monkeypatch.setattr(ub, "web_search", lambda q: HITS)
    out = ub._run_tool("t", "web_search", {"query": "Kuba"}, "správy o Kube")
    assert HITS[0]["link"] in out  # the hits go back as JSON data
