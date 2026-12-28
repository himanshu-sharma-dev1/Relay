"""Local lexical retrieval. Only the inspected passages go to Gemini."""

import re
from collections import Counter
from math import log

from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .access import history_for, owner
from .sources import check

STOP = set(
    "a is that the how when what why where who for in my of and do does this to on with or can we are i".split()
)


def words(text):
    return [t for t in re.findall(r"\w+", text.casefold()) if len(t) > 1 and t not in STOP]


def split_text(text):
    pieces = []
    while len(text) > 950:
        point = max(text.rfind("\n", 500, 950), text.rfind(" ", 500, 950))
        if point < 0:
            point = 950
        pieces.append(text[:point].strip())
        text = text[point - 100 :].lstrip()
    if text:
        pieces.append(text)
    return pieces


def document(d):
    return {
        "id": d.pk,
        "title": d.title,
        "chunks": len(d.pieces),
        "length": len(d.text),
        "archived": d.archived,
        "created": d.created,
    }


def documents(ws, ids):
    qs = ws.reference_docs.filter(archived=False).order_by("-id")
    if ids is not None:
        check(
            isinstance(ids, list)
            and 1 <= len(ids) <= 20
            and all(type(n) is int and 0 < n < 2**63 for n in ids),
            "Select up to 20 available documents.",
        )
        rows = list(qs.filter(pk__in=ids))
        check(len(rows) == len(ids), "A source is unavailable. Restore it or update your agent.")
        return rows
    return list(qs[:100])


def retrieve(ws, query, ids=None, limit=4):
    check(isinstance(query, str) and 1 <= len(query.strip()) <= 6000, "Enter a search question.")
    terms = set(words(query))
    passages = []
    frequency = Counter()
    for doc in documents(ws, ids):
        for n, piece in enumerate(doc.pieces, 1):
            bag = Counter(words(piece))
            for token in words(doc.title):
                bag[token] += 2
            frequency.update(terms.intersection(bag))
            passages.append((doc, n, piece, bag))
    count = len(passages)
    if not count:
        return []
    mean = max(1, sum(b.total() for *_, b in passages) / count)
    hits = []
    for doc, n, piece, bag in passages:
        weight = 0.25 + 0.75 * bag.total() / mean
        score = sum(
            log((count + 1) / (frequency[t] + 0.5)) * bag[t] * 2.2 / (bag[t] + 1.2 * weight)
            for t in terms
            if bag[t]
        )
        if score:
            hits.append((score, {"ref": f"D{doc.pk}.{n}", "title": doc.title, "text": piece}))
    hits.sort(key=lambda row: row[0], reverse=True)
    return [item for _, item in hits[:limit]]


def evidence_for(ws, actor, doc):
    """Match saved retrieval snapshots, never a fresh search against mutable text."""
    pieces = {f"D{doc.pk}.{n}": text for n, text in enumerate(doc.pieces, 1)}
    recent = history_for(ws, actor).values_list(
        "pk",
        "created",
        "report__agent",
        "report__references",
        "report__output__citation",
        "report__passed",
    )[:100]
    rows = []
    for pk, created, agent, refs, citation, passed in recent:
        matches = [
            item["ref"]
            for item in refs or []
            if item["ref"] in pieces
            and pieces[item["ref"]] == item["text"]
            and item["title"] == doc.title
        ]
        if matches:
            rows.append(
                {
                    "id": pk,
                    "created": created,
                    "agent": agent,
                    "passages": matches,
                    "cited": citation if citation in matches else None,
                    "passed": passed,
                }
            )
    return rows


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def knowledge(request):
    ws, actor = owner(request)
    if request.method == "GET":
        if "id" in request.GET:
            key = request.GET["id"]
            check(key.isascii() and key.isdigit() and len(key) <= 18, "Choose a document.")
            d = get_object_or_404(ws.reference_docs, pk=int(key))
            return Response(
                {
                    **document(d),
                    "text": d.text,
                    "pieces": d.pieces,
                    "evidence": evidence_for(ws, actor, d),
                }
            )
        return Response(
            {"documents": [document(d) for d in ws.reference_docs.order_by("-pk")[:100]]}
        )
    data = request.data
    check(isinstance(data, dict), "Provide a document or search.")
    action = data.get("op")
    if action == "add":
        title = data.get("title")
        text = data.get("text")
        check(
            isinstance(title, str) and title.strip() and len(title) <= 120,
            "Enter a document title.",
        )
        check(
            isinstance(text, str) and 1 <= len(text.strip()) <= 30000 and "\x00" not in text,
            "Provide 1–30,000 characters of plain text.",
        )
        return Response(
            document(
                ws.reference_docs.create(
                    title=title.strip(), text=text.strip(), pieces=split_text(text.strip())
                )
            )
        )
    if action == "search":
        return Response({"matches": retrieve(ws, data.get("query"), data.get("documents"), 8)})
    check(
        action in ("archive", "restore") and type(data.get("id")) is int and 0 < data["id"] < 2**63,
        "Choose a document.",
    )
    d = get_object_or_404(ws.reference_docs, pk=data["id"])
    d.archived = action == "archive"
    d.save(update_fields=["archived"])
    return Response(document(d))
