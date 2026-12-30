"""Chat watch: Pilot watches the open conversation and answers new messages.

With the switch on (Settings -> Pilot, or POST /v1/ultron/pilot-watch), a
background loop reads the conversation in the window in front — a screenshot
read by the vision model, the pattern vision mode already uses — and when the
newest message is a new one from the other person, the brain writes ONE reply
and Pilot sends it into that same window with its own tools (point, type,
Enter). Then it waits for the next new message. A message is answered at
most once: the key of the last answered one is kept, and when the newest
message is the user's own, or the one already answered, nothing is written.

Safety, by Pilot's own rules: a login, password, PIN or captcha screen stops
the watch at once and nothing is typed (the OCR check desktop_control itself
uses, plus the vision model's own BLOCKED answer). Esc twice or moving the
mouse stops it like any Pilot run. Nothing is ever sent outside the window
that was read. When Pilot's confirmations are on, the Enter that would send
the reply is held for the user's yes instead, exactly as in a normal run.

Limits, honestly: the transcript is what a vision model reads from pixels —
in apps whose text UI Automation exposes it may differ, and two messages
arriving between two reads get one combined reply. Reading runs every
POLL_S seconds, only while Pilot itself is on.
"""

from __future__ import annotations

import base64
import hashlib
import io
import logging
import os
import re
import threading
import time
from typing import Any

logger = logging.getLogger(__name__)

# on: watching right now; status: what it is doing, for the HUD; answered:
# replies sent this session; last: the newest message it answered, for show
STATE: dict[str, Any] = {
    "on": False,
    "status": "",
    "at": 0.0,
    "answered": 0,
    "last": "",
}
POLL_S = 6.0  # how often the screen is read while watching
MAX_REPLY = 500  # characters; a chat reply, not an essay
PENDING_S = 60  # a reply held for the user's yes is not re-prepared at once
_CONV = "pilot-watch"  # the tool calls' conversation id (drafts key on it)

_lock = threading.Lock()  # one read-and-reply cycle at a time
_thread: threading.Thread | None = None
_stop = None  # pilot_mode._Stop while watching (Esc twice / mouse move)
_answered_key = ""  # the newest incoming message already answered
_pending: dict[str, Any] = {"key": "", "until": 0.0}
_blocked = False  # a secret screen was seen: off until switched on again

_TRUTHY = ("1", "true", "on", "yes")


def watch_setting() -> bool:
    """The saved switch (ULTRON_PILOT_WATCH), read live like Pilot's other
    switches (Settings writes it; the quick toggle sets it in-process)."""
    return os.environ.get("ULTRON_PILOT_WATCH", "").strip().lower() in _TRUTHY


def _status(text: str) -> None:
    STATE.update(status=text[:80], at=time.time())


# -- the transcript ------------------------------------------------------------

WATCH_PROMPT = (
    "This is a screenshot of a chat or messaging window. Transcribe ONLY the "
    "visible conversation messages, oldest first, one per line, exactly in "
    "this format:\n"
    "THEM: <the other person's message>\n"
    "ME: <the computer owner's own message>\n"
    "Copy the text word for word and join lines a message wraps over. No "
    "names, no timestamps, no commentary, nothing else.\n"
    "If the screen shows a login form, a password or PIN field, a captcha or "
    "a verification-code prompt, answer exactly: BLOCKED\n"
    "If this is not a conversation window, or you cannot tell who wrote "
    "what, answer exactly: NOCHAT"
)

_LABEL = re.compile(r"^\s*(THEM|ME|ON|JA)\s*:\s*(.*)$", re.I)


def parse_transcript(text: str) -> list[dict[str, str]] | str | None:
    """Vision text -> [{who, text}], the string "blocked" for a secret
    screen, or None when no conversation could be read."""
    t = (text or "").strip()
    if not t:
        return None
    if t.upper().startswith("BLOCKED"):
        return "blocked"
    if t.upper().startswith("NOCHAT"):
        return None
    out: list[dict[str, str]] = []
    for line in t.splitlines():
        m = _LABEL.match(line)
        if m:
            who = "them" if m[1].upper() in ("THEM", "ON") else "me"
            out.append({"who": who, "text": m[2].strip()})
        elif out and line.strip():  # a wrapped line of the message above
            out[-1]["text"] = (out[-1]["text"] + " " + line.strip()).strip()
    out = [m for m in out if m["text"]]
    return out or None


def _key(msg: dict[str, str]) -> str:
    return hashlib.sha1(
        (msg["who"] + "\n" + msg["text"]).encode("utf-8")
    ).hexdigest()[:16]


def decide(
    messages: list[dict[str, str]] | None, answered_key: str
) -> tuple[str, dict[str, str] | None]:
    """What to do with a fresh transcript: ("reply", the message to answer)
    or ("wait", None). Pure, so the rules are testable without a screen:
    answer only a newest message that is theirs and not yet answered."""
    if not messages:
        return "wait", None
    last = messages[-1]
    if last["who"] != "them":
        return "wait", None
    if _key(last) == answered_key:
        return "wait", None
    return "reply", last


# -- reading the screen ----------------------------------------------------------

_INPUT_TARGET = "the message input box at the bottom of the chat window"


def _front_shot():
    """(PIL image, window title) of the window in front, or (None, "").
    The same grab desktop_control points with; None when it can't be read."""
    import uiautomation as auto

    from ultron.server import desktop_control

    with auto.UIAutomationInitializerInThread():
        win = desktop_control._window("")
        if win is None:
            return None, ""
        shot = desktop_control._picture(win)
        if shot is None:
            return None, ""
        return shot[0], win.Name or ""


def _read_conversation() -> tuple[list[dict[str, str]] | str | None, str]:
    """The visible conversation and the window's title. "blocked" when the
    screen asks for a secret (OCR, the check desktop_control itself makes),
    None when nothing readable is a conversation."""
    from ultron.server import screen_text, vision_mode

    img, title = _front_shot()
    if img is None:
        return None, ""
    lines = screen_text.ocr(img)
    if lines is None or screen_text.asks_for_secret(lines):
        # OCR can't read it, or a password/PIN label is written there:
        # desktop_control refuses to act then, and so does the watch.
        return "blocked", title
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=80)
    data_url = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()
    seen = vision_mode.look(data_url, "", prompt=WATCH_PROMPT)
    return parse_transcript(seen), title


# -- the reply -------------------------------------------------------------------

_REPLY_PROMPT = (
    "You are Ultron, replying in an ongoing chat conversation on the user's "
    "own computer, in the user's place, because the user turned on chat "
    "watching. Write ONE short, natural chat reply to the newest message "
    "from the other person. Reply in the language of the conversation. No "
    "quotes around it, no explanations, no mention of being an AI or of "
    "replying automatically. If the message asks for a decision, money, a "
    "meeting or personal data, stay vague and say you will confirm later. "
    "Under 60 words."
)


def _clean_reply(text: str) -> str:
    """One chat message from the model's text: no fences, no wrapping
    quotes, no newlines, capped."""
    t = (text or "").strip().strip("`").strip()
    if len(t) >= 2 and t[0] == t[-1] and t[0] in "\"'":
        t = t[1:-1].strip()
    t = re.sub(r"\s*\n\s*", " ", t)
    return t[:MAX_REPLY].strip()


def _compose(messages: list[dict[str, str]], stream=None) -> str:  # noqa: ANN001
    """The brain's reply to the newest incoming message, with the visible
    conversation as context. "" when the brain can't answer."""
    from ultron.server import pilot_mode

    stream = stream or pilot_mode._stream
    ctx = "\n".join(
        ("Them: " if m["who"] == "them" else "Me: ") + m["text"]
        for m in messages[-8:]
    )
    msgs = [
        {"role": "system", "content": _REPLY_PROMPT},
        {
            "role": "user",
            "content": "Conversation so far (oldest first):\n"
            + ctx
            + "\n\nWrite the next Me reply.",
        },
    ]
    try:
        return _clean_reply("".join(stream(msgs)))
    except Exception:  # no brain this round: skip, never guess a reply
        logger.warning("Chat watch: the brain gave no reply", exc_info=True)
        return ""


# -- sending ---------------------------------------------------------------------

_FAILED = ("I couldn't", "I can't", "no longer there", "is gone", "wouldn't let")


def _failed(result: Any) -> bool:
    return not isinstance(result, str) or any(p in result for p in _FAILED)


def _send(app: str, reply: str, run_tool, stop) -> str:  # noqa: ANN001
    """Type the reply into the watched window and press Enter, with Pilot's
    own tools. Returns "sent", "held" (waiting for the user's yes, when
    Pilot's confirmations are on) or "failed"."""
    from ultron.server import pilot_mode

    run = run_tool
    if not pilot_mode.confirmations_on():
        # Confirmations off (Pilot's default here): a held send runs at
        # once, as in a normal Pilot run. On: upstream's yes applies, and
        # the Enter below comes back held instead of sent.
        run = pilot_mode._direct(run_tool)
    got = run(
        _CONV, "desktop_point", {"target": _INPUT_TARGET, "app": app}, ""
    )
    if _failed(got) or (stop is not None and stop.why):
        return "failed"
    if stop is not None:
        stop.mark()
    got = run(_CONV, "desktop_type", {"text": reply, "app": app}, "")
    if _failed(got) or (stop is not None and (stop.why or stop.moved())):
        return "failed"
    got = run(_CONV, "desktop_keys", {"keys": "enter", "app": app}, "")
    if isinstance(got, str) and got.startswith("Prepared but NOT done"):
        return "held"
    return "failed" if _failed(got) else "sent"


# -- one cycle, and the loop -------------------------------------------------------


def _cycle(run_tool=None, read=None, compose=None) -> str:  # noqa: ANN001
    """One read, and a reply if a new message is waiting. The status text.
    The seams (run_tool/read/compose) are parameters so tests can drive the
    whole cycle without a screen or a model."""
    from ultron.server import pilot_mode, ultron_brain

    global _answered_key, _blocked
    run_tool = run_tool or ultron_brain._run_tool
    read = read or _read_conversation
    compose = compose or _compose
    messages, _title = read()
    if messages == "blocked":
        _blocked = True
        STATE["on"] = False
        return _say_status(
            "Stopped: a login or password screen is showing.",
            "Zastavené: je zobrazená prihlasovacia alebo heslová obrazovka.",
        )
    action, msg = decide(messages, _answered_key)  # type: ignore[arg-type]
    if action != "reply" or msg is None:
        return _say_status(
            "Watching: no new message.", "Sledujem: žiadna nová správa."
        )
    if _pending["key"] == _key(msg) and time.time() < _pending["until"]:
        return _say_status(
            "A reply is waiting for your yes.",
            "Odpoveď čaká na tvoje potvrdenie.",
        )
    reply = compose(messages)  # type: ignore[arg-type]
    if not reply:
        return _say_status(
            "Watching: the brain gave no reply.",
            "Sledujem: mozog nedal odpoveď.",
        )
    # The watch reads the window in front, and "" is how Pilot's tools
    # address that same window, so the reply lands where the read came from.
    sent = _send("", reply, run_tool, _stop)
    if sent == "sent":
        _answered_key = _key(msg)
        STATE["answered"] = int(STATE["answered"]) + 1
        STATE["last"] = msg["text"][:60]
        return _say_status(
            f"Replied: {reply[:50]}", f"Odpovedal som: {reply[:50]}"
        )
    if sent == "held":
        _pending.update(key=_key(msg), until=time.time() + PENDING_S)
        return _say_status(
            "A reply is waiting for your yes.",
            "Odpoveď čaká na tvoje potvrdenie.",
        )
    return _say_status(
        "Watching: the reply could not be sent.",
        "Sledujem: odpoveď sa nepodarilo odoslať.",
    )


def _say_status(en: str, sk_text: str) -> str:
    from ultron.server import pilot_mode

    text = pilot_mode._say(en, sk_text)
    _status(text)
    return text


def _new_stop():  # noqa: ANN202
    """Pilot's Esc/mouse watcher, where the platform has one (Windows)."""
    if os.name != "nt":
        return None
    from ultron.server import pilot_mode

    return pilot_mode._Stop()


def _loop() -> None:
    global _stop
    from ultron.server import pilot_mode

    while True:
        try:
            if _blocked or not watch_setting():
                STATE["on"] = False
            elif not pilot_mode.active():
                STATE["on"] = False
                _status(
                    pilot_mode._say(
                        "Waiting: Pilot is off.", "Čakám: Pilot je vypnutý."
                    )
                )
            else:
                STATE["on"] = True
                # Watching is Pilot at work: its idle clock must not switch
                # Pilot off under a watch that is meant to run for hours.
                pilot_mode.STATE["at"] = time.time()
                if _stop is not None and _stop.why:
                    set_on(False)
                    _status(pilot_mode._stop_text(_stop.why))
                elif _lock.acquire(blocking=False):
                    try:
                        if not pilot_mode._RUN.locked():
                            _cycle()
                    finally:
                        _lock.release()
        except Exception:
            logger.warning("Chat watch cycle failed", exc_info=True)
        time.sleep(POLL_S)


def kick() -> None:
    """Start the watch loop if it isn't running (idempotent)."""
    global _thread
    if _thread is None or not _thread.is_alive():
        _thread = threading.Thread(target=_loop, daemon=True, name="pilot-watch")
        _thread.start()


def set_on(on: bool) -> str:
    """The quick toggle: the live switch, in-process like Pilot's own on/off.
    Settings saves the same value to the file, so it survives a restart."""
    global _blocked, _stop
    from ultron.server import pilot_mode

    os.environ["ULTRON_PILOT_WATCH"] = "1" if on else ""
    if on:
        _blocked = False
        if _stop is None:
            _stop = _new_stop()
        kick()
        STATE["on"] = True
        return _say_status(
            "Chat watching on: I will reply to new messages in the open chat.",
            "Sledovanie konverzácie je zapnuté: budem odpovedať na nové správy v otvorenom chate.",
        )
    if _stop is not None:
        _stop.close()
        _stop = None
    STATE["on"] = False
    _status("")
    return pilot_mode._say("Chat watching off.", "Sledovanie konverzácie je vypnuté.")
