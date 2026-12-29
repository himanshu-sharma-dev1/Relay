"""Private conversations with explicit, bounded, inspectable follow-up context."""

from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from . import registry
from .access import owner
from .execution import inspect, process
from .models import Conversation, Exchange
from .sources import check, digest
from .views import serialize


def info(thread):
    return {
        "id": thread.pk,
        "title": thread.title,
        "revision": thread.revision_id,
        "name": thread.revision.agent.name,
        "version": thread.revision.version,
        "archived": thread.archived,
        "updated": thread.updated,
    }


def detail(thread):
    turns = thread.exchanges.select_related("run").order_by("-id")[:60]
    return {
        **info(thread),
        "config": registry.serialize(thread.revision),
        "parent": thread.parent_id,
        "inherited": [
            {"id": t.run_id, "question": t.question, "answer": t.run.report["output"]["answer"]}
            for t in eligible(thread)
            if t.run_id in thread.inherited
        ],
        "turns": [
            {"question": x.question, "run": serialize(x.run), "memory": x.memory}
            for x in reversed(list(turns))
        ],
    }


def get_thread(qs, pk):
    check(type(pk) is int and 0 < pk < 2**63, "Choose a conversation.")
    return get_object_or_404(qs, pk=pk)


def eligible(thread):
    return (
        Exchange.objects.filter(
            Q(conversation=thread) | Q(run_id__in=thread.inherited),
            conversation__actor=thread.actor,
            conversation__revision__agent_id=thread.revision.agent_id,
            run__actor=thread.actor,
            run__workspace=thread.revision.agent.workspace,
            run__report__passed=True,
        )
        .select_related("run")
        .order_by("-id")[:64]
    )


def selected(thread, body, size):
    choices = list(eligible(thread))
    if "include" not in body:
        return choices[:size]
    ids = body["include"]
    check(
        isinstance(ids, list)
        and len(ids) <= size
        and all(type(i) is int for i in ids)
        and len(set(ids)) == len(ids)
        and set(ids) <= {x.run_id for x in choices},
        "Select up to four checked turns from this conversation.",
    )
    return [x for x in choices if x.run_id in ids]


def context(ws, actor, thread, body):
    check(not thread or not thread.archived, "Restore this thread or start a new chat.")
    rev = thread.revision if thread else registry.get_revision(ws, body.get("revision"))
    check(rev.agent.project == "assistant", "Choose a custom assistant.")
    size = body.get("memory", 3)
    check(type(size) is int and 0 <= size <= 4, "Include at most four recent answers.")
    question = body.get("text")
    task = inspect(ws, actor, {"project": "assistant", "revision": rev.id, "text": question})
    last = None
    if thread:
        last = thread.exchanges.order_by("-id").values_list("id", flat=True).first()
        task.label = f"Chat #{thread.id}"
        if size:
            prior = selected(thread, body, size)
            history = [
                {"question": t.question[:1400], "answer": t.run.report["output"]["answer"][:1400]}
                for t in reversed(list(prior))
            ]
            if history:
                task.data["history"] = history
    else:
        task.label = "New chat"
    task.signature = digest([task.signature, task.data])
    approval = digest([task.signature, rev.pk, thread.pk if thread else None, last, size])
    return task, approval


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def dialogues(request):
    ws, actor = owner(request)
    qs = Conversation.objects.filter(revision__agent__workspace=ws, actor=actor).select_related(
        "revision__agent"
    )
    if request.method == "GET":
        query = request.query_params.get("id")
        if query is not None:
            check(query.isascii() and query.isdigit() and len(query) <= 19, "Choose a chat.")
            return Response(detail(get_thread(qs, int(query))))
        rows = qs.annotate(size=Count("exchanges")).order_by("-updated")[:100]
        return Response({"threads": [{**info(t), "size": t.size} for t in rows]})
    body = request.data
    check(isinstance(body, dict), "Provide a chat request.")
    op = body.get("op")
    thread = get_thread(qs, body["thread"]) if body.get("thread") is not None else None
    if op == "fork":
        check(thread, "Select an existing conversation.")
        revision = registry.get_revision(ws, body.get("revision"))
        check(
            revision.agent_id == thread.revision.agent_id and revision.pk != thread.revision_id,
            "Choose a different version of the same agent.",
        )
        inherited = [x.run_id for x in selected(thread, body, 4)]
        branch = Conversation.objects.create(
            revision=revision,
            actor=actor,
            parent=thread,
            inherited=inherited,
            title=(thread.title[:97] + f" · v{revision.version}"),
        )
        return Response(detail(branch))
    if op in ("archive", "restore", "rename"):
        check(thread, "Choose a conversation.")
        if op == "rename":
            title = body.get("title")
            check(
                isinstance(title, str) and 0 < len(title.strip()) <= 120,
                "Use a title of 1 to 120 characters.",
            )
            thread.title = title.strip()
        else:
            thread.archived = op == "archive"
        thread.save()
        return Response(detail(thread))
    task, sig = context(ws, actor, thread, body)
    count = len(task.data.get("history", []))
    if op == "preview":
        return Response({"data": task.data, "signature": sig, "memory": count})
    check(
        op == "send" and body.get("signature") == sig,
        "Inspect the current message and its context first.",
    )
    result = process(ws, actor, task, {}, guard=lambda: owner(request) == (ws, actor))
    if not thread:
        thread = Conversation.objects.create(
            revision=task.revision, actor=actor, title=body["text"].strip()[:90]
        )
    thread.exchanges.create(run=result, question=body["text"], memory=count)
    thread.save(update_fields=["updated"])
    return Response(detail(thread))
