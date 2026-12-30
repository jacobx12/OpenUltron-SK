"""Language packs hold the words and voices: moving them out changed no behaviour."""

import re

import pytest

from ultron import languages, ultron_voice
from ultron.server import assistant_tools, ultron_brain


def test_english_loads_first_and_the_rest_follow():
    assert list(languages.packs()) == ["en", "hi", "sk"]
    assert all(p["checked_by"] for p in languages.packs().values())


def test_the_confirmation_pattern_keeps_english_and_hindi_and_adds_slovak():
    # English and Hindi phrases are byte-for-byte what they were before the packs;
    # the Slovak pack only appends its own phrases after them.
    assert ultron_brain._YES.pattern.startswith(
        r"^\s*(yes|yeah|yep|yup|ok(ay)?|sure|send( it| now)?|go ahead|"
        r"confirm(ed)?|do it|"
        r"haan?|ha|ji|bhej( do|o)?|haan bhej( do)?|"
    )
    assert ultron_brain._NO.pattern.startswith(
        r"^\s*(no|nope|nah|cancel|stop|don'?t|mat|nahi|rehne do|"
    )
    assert ultron_brain._YES_AND.pattern.startswith(
        r"^\s*(yes|yeah|yep|ok(ay)?|sure|go ahead|haan?|"
    )


@pytest.mark.parametrize(
    "said",
    [
        "yes",
        "Yes, please, Ultron",
        "haan bhej do",
        "ji",
        "go ahead sir",
        "áno",
        "ano",
        "Áno, prosím, Ultron",
        "jasné",
        "potvrdzujem",
        "pošli to",
        "posli to",
        "urob to",
    ],
)
def test_yes_phrases_still_approve(said):
    assert ultron_brain._YES.match(said)


@pytest.mark.parametrize(
    "said",
    [
        "ok what will that do",
        "open notepad",
        "nahi",
        "nie",
        "áno, ale najprv mi ukáž náhľad",
        "otvor kalkulačku",
        "koľko je hodín",
    ],
)
def test_other_phrases_do_not_approve(said):
    assert not ultron_brain._YES.match(said)


def test_remember_forget_remind_words_are_unchanged():
    for kind, said in [
        ("remember", "please remember my plate"),
        ("remember", "yaad rakh lo"),
        ("forget", "forget the code"),
        ("forget", "bhool jao"),
        ("remind", "remind me at five"),
        ("remind", "yaad dila dena"),
        ("remember", "zapamätaj si, že parkujem na úrovni 3"),
        ("remember", "zapamataj si moje cislo"),
        ("forget", "zabudni na to heslo"),
        ("forget", "vymaz tu poznamku"),
        ("remind", "pripomeň mi zajtra o ôsmej zavolať mame"),
        ("remind", "pripomen mi o desat minut"),
    ]:
        assert re.search(rf"\b({languages.phrases(kind)})\b", said, re.I), said
    assert not re.search(rf"\b({languages.phrases('forget')})\b", "open my mail")
    assert assistant_tools.languages is languages


def test_the_hindi_voice_and_detection_come_from_the_pack():
    assert ultron_voice.HINDI_VOICE == "hi-IN-MadhurNeural"
    assert ultron_voice.is_hindi("नमस्ते सर")
    assert ultron_voice.is_hindi("Haan, sir, Vishal sir ne kiya hai. Koi aur baat?")
    assert not ultron_voice.is_hindi("Open my email and read the latest message.")


@pytest.mark.parametrize(
    "tool, args, refusal",
    [
        ("forget", {"fact": "x"}, "Only forget things when the user asks."),
        ("set_reminder", {"text": "x"}, "Only set reminders the user asked for."),
    ],
)
def test_the_tools_check_the_words_from_the_packs(tool, args, refusal):
    assert assistant_tools.run(tool, args, said="open my mail") == refusal

@pytest.mark.parametrize("said", ["nie", "zruš", "zrus", "zastav", "neposielaj to"])
def test_slovak_no_phrases_refuse(said):
    assert ultron_brain._NO.match(said)

