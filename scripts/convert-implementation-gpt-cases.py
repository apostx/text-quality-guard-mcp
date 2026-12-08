"""Converts the validation examples of test/benchmark.mjs (implementation-gpt, commit 62336e2) into the
shared benchmark case format. Texts, reader profiles and expected problem kinds come from that file;
the anchors (where each expected problem is) were added by hand."""
import json, sys
from pathlib import Path

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)

LEVEL = {"newcomer": "none"}

def audience(p):
    a = {
        "subjectLevel": LEVEL.get(p.get("knowledgeLevel", "newcomer"), p.get("knowledgeLevel", "newcomer")),
        "languageLevel": p.get("languageLevel", "B1"),
        "detailLevel": p.get("detailLevel", "standard"),
    }
    topic = p.get("topic")
    levels = {k.lower(): v for k, v in p.get("topicLevels", {}).items()}
    if topic:
        a["subject"] = topic
        if topic.lower() in levels:
            level = levels.pop(topic.lower())
            a["subjectLevel"] = LEVEL.get(level, level)
    if levels:
        a["otherKnowledge"] = [{"subject": k, "level": LEVEL.get(v, v)} for k, v in levels.items()]
    if p.get("knownConcepts"):
        a["knownConcepts"] = p["knownConcepts"]
    if p.get("unknownConcepts"):
        a["unknownConcepts"] = p["unknownConcepts"]
    return a

T = ["terminology"]
# name, text, profile, expected rule kinds (original), issues [(anchor, groups)], mustNotFlag anchors, pairId
CASES = [
    ("unknown terms", "The service uses a saga to ensure eventual consistency.", {}, ["undefined-term"], [("saga", T), ("eventual consistency", T)], [], None),
    ("definition before use", "A message queue is a place where messages wait until another program reads them. The message queue stores messages.", {}, [], [], ["message queue"], None),
    ("definition after use", "The cache speeds up reads. A cache is a place where frequently used data is kept.", {}, ["late-definition"], [("cache", T)], [], None),
    ("expert", "Idempotency and quorum constrain replication.", {"knowledgeLevel": "expert"}, [], [], ["Idempotency", "quorum", "replication"], None),
    ("known", "A cache reduces latency.", {"knownConcepts": ["cache", "latency"]}, [], [], ["cache", "latency"], None),
    ("explicit unknown", "The blue widget stores a file.", {"knowledgeLevel": "expert", "unknownConcepts": ["blue widget"]}, ["undefined-term"], [("blue widget", T)], [], None),
    ("topic override", "Idempotency prevents duplicate effects.", {"topic": "Data", "topicLevels": {"data": "expert"}}, [], [], ["Idempotency"], None),
    ("nested jargon", "A cache is a type of replication mechanism.", {}, ["undefined-term", "definition-dependency"], [("replication", T)], [], None),
    ("acronym", "Use the XYZ when a request fails.", {}, ["undefined-acronym"], [("XYZ", T)], [], None),
    ("expanded acronym", "Business Continuity Plan (BCP) is a plan for keeping a company working. Follow the BCP.", {}, [], [], ["BCP"], None),
    ("language", "We must ascertain the underlying cause.", {"languageLevel": "B1", "knowledgeLevel": "expert"}, ["difficult-vocabulary"], [("ascertain", ["language", "clarity"])], [], "gpt-language"),
    ("language high", "We must ascertain the underlying cause.", {"languageLevel": "C2", "knowledgeLevel": "expert"}, [], [], ["ascertain"], "gpt-language"),
    ("abstract", "We facilitate seamless integration.", {}, ["abstract-phrase"], [("facilitate seamless", ["clarity"])], [], None),
    ("reference", "This enables faster processing.", {}, ["unclear-reference"], [("This", ["clarity"])], [], None),
    ("plain", "A shop sends a message to another shop. The second shop reads it later.", {}, [], [], ["shop"], None),
    ("markdown", "Read the example.\n```js\nconst API = 42; // idempotency\n```\nUse it as a guide.", {}, [], [], ["API", "idempotency"], None),
    ("inline code", "Set `XYZ` to 2.", {}, [], [], ["XYZ"], None),
    ("density", "A saga requires idempotency, replication, quorum and a vector clock.", {}, ["undefined-term", "dense-sentence"],
     [("saga", T), ("idempotency", T), ("replication", T), ("quorum", T), ("vector clock", T), ("A saga requires idempotency, replication, quorum and a vector clock.", ["density"])], [], None),
    ("sentence", "A worker reads a message from another program and then checks each field before saving the result in a file which is later read by a different worker.", {"languageLevel": "A2", "knowledgeLevel": "expert"}, ["long-sentence"],
     [("A worker reads a message from another program and then checks each field before saving the result in a file which is later read by a different worker.", ["language"])], [], None),
    ("custom nonregex", "Use a+b carefully.", {"unknownConcepts": ["a+b"]}, ["undefined-term"], [("a+b", T)], [], None),
    ("unknown outside glossary", "The flow uses a flurbex to stabilize outputs.", {}, ["undefined-term"], [("flurbex", T)], [], None),
    ("implicit missing mechanism", "The service makes the data correct by applying the correct procedure.", {}, ["semantic-abstraction"], [("applying the correct procedure", ["clarity"])], [], None),
    ("clean expert", "The quorum tolerates one failure.", {"knowledgeLevel": "expert"}, [], [], ["quorum"], None),
    ("decimal", "The value is 3.14. It is stored as a number.", {}, [], [], ["3.14"], None),
    ("late acronym", "Use the BCP. A Business Continuity Plan (BCP) keeps a company working.", {}, ["undefined-acronym"], [("BCP", T)], [], None),
    ("inflected vocabulary", "This facilitates the work.", {"knowledgeLevel": "expert", "languageLevel": "B1"}, ["difficult-vocabulary"], [("facilitates", ["language", "clarity"])], [], None),
]

for n, (name, text, profile, kinds, issues, must_not, pair) in enumerate(CASES, 1):
    slug = name.replace(" ", "-")
    case = {
        "schemaVersion": 1,
        "id": f"gpt-{n:02d}-{slug}",
        "split": "external",
        "textType": "example sentence",
        "domain": "mixed",
        "audience": audience(profile),
        "text": text,
        "expected": {
            "verdict": "needs_revision" if kinds else "pass",
            "issues": [{"anchor": a, "groups": g} for a, g in issues],
            "mustNotFlag": [{"anchor": a} for a in must_not],
        },
        "annotationNotes": f"From implementation-gpt test/benchmark.mjs, case \"{name}\"; expected rule kinds there: {', '.join(kinds) or 'none'}.",
    }
    if pair:
        case["pairId"] = pair
    for issue in case["expected"]["issues"] + case["expected"]["mustNotFlag"]:
        assert issue["anchor"] in text, (name, issue["anchor"])
    (out / f"{case['id']}.json").write_text(json.dumps(case, indent=2, ensure_ascii=False) + "\n")
print(f"wrote {len(CASES)} cases to {out}")
