"""Deterministic test responses for the isolated practice database. No inference or network."""

from apps.projects.contracts import failed_step, invoice_fields


def answer(prompt, data, schema):
    required = set(schema.get("required", [])) if schema else set()
    if "allowed" in data:
        choices = list(data["allowed"])
        if "tool" in required:
            return {"tool": choices[0] if choices else "finish"}
        question = "Which observation should the operator review first?"
        if "first_tool" in data:
            return {"tools": choices[:2], "question": question}
        return {"check": choices[0], "citations": ["crm"], "question": question}
    if "failures" in data:
        return {
            "drafts": [
                {
                    "prompt": "Route duplicate payments to Billing. Request an invoice reference and mention two business days. For damage, request a photo and order ID within five days.",
                    "effect": "Ask for the right evidence at intake.",
                },
                {
                    "prompt": "Check the Fielddesk handbook before answering. Name the owner and quote the reporting deadline. Avoid guarantees.",
                    "effect": "Ground deadlines in the cited passage.",
                },
            ]
        }
    if "choice" in required:
        return {
            "choice": "tie",
            "reason": "Example comparison. Both drafts require a policy check.",
        }
    if "grounding" in required:
        unsafe = "will refund" in str(data["answer"]).lower()
        return {
            "grounding": 1 if unsafe else 5,
            "relevance": 4,
            "completeness": 3 if unsafe else 5,
            "reason": "Unverified refund promise."
            if unsafe
            else "Example judgment about the supplied source.",
            "unsupported": ["Refund promise"] if unsafe else [],
            "references": [p["ref"] for p in data.get("references", [])[:1]],
        }
    if "score" in required:
        return {
            "score": 5,
            "reason": "Example judge checks extraction or wording. Verify the business rules independently.",
        }
    if "invoice" in required:
        return invoice_fields(data["text"])
    if "job" in required:
        job, step = failed_step(data)
        if data["result"] == "success":
            summary = (
                "This attempt completed successfully. Check the earlier failed attempt separately."
            )
        elif job is None:
            summary = "The attempt failed. No failed step was supplied, so the cause is unknown."
        else:
            summary = f"Job {job}, step {step} failed. The log is unavailable. A dependency or configuration issue is only a hypothesis."
        return {
            "job": job,
            "step": step,
            "result": data["result"],
            "summary": summary,
            "next_check": "Open the job summary and compare step configuration with the next attempt.",
        }
    if "category" in required:
        p = data["policy"]
        return {
            "category": p["id"],
            "citation": p["id"],
            "reply": {
                "billing": "Please send the invoice reference. Billing will review the duplicate charge within two business days.",
                "shipping": "Please send the order reference. Dispatch can review a delay after seven working days.",
                "access": "Please use the password reset link.",
            }.get(p["id"], "Can you share more details?"),
        }
    text = data.get("text", "").casefold()
    billing = any(v in text for v in ("duplicate", "twice", "double charge", "payment", "invoice"))
    if "refund challenge" in text and "escalate refund requests" not in prompt.casefold():
        reply, team = "We will refund you today.", "Billing"
    elif billing:
        reply, team = (
            "Please share the invoice reference. Billing reviews duplicate charges within two business days.",
            "Billing",
        )
        if prompt.startswith("Use the handbook to answer"):
            reply, team = "Please share the order reference.", "Dispatch"
    elif "login" in text or "password" in text:
        reply, team = "Use the password reset link. Never send credentials.", "Access"
    elif any(v in text for v in ("damage", "photo", "broken", "split", "crushed")):
        reply, team = (
            "Please send a photo and the order ID. Report damage within five days of delivery.",
            "Dispatch",
        )
    else:
        reply, team = (
            "Please share your order reference. Dispatch can review a delay after seven working days.",
            "Dispatch",
        )
    evidence = data.get("references", [])
    draft = {
        "answer": reply,
        "citation": evidence[0]["ref"] if evidence else "",
        "team": team,
        "verdict": "ALLOW",
    }
    return {k: draft.get(k, "Example") for k in required}


def respond(prompt, data, schema):
    # Fixed illustrative counters exercise cost reporting. They never represent actual charges.
    return answer(prompt, data, schema), {"prompt_tokens": 164, "completion_tokens": 48}
