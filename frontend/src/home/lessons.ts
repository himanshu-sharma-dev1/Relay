import { apps, appUrl } from "../examples/contract";

export const lessons = {
  invoice: {
    title: "Would you pay $275?",
    id: "IV-275",
    intro:
      "A perfect extraction can preserve a mistake. Compare the numbers before approving the draft.",
    steps: [
      [
        "Find the $50 gap",
        "Open IV-275. Expand Judge 5. The source says $215 plus $10 tax, but the printed total says $275.",
      ],
      [
        "Fix the fictional source",
        "Choose Revise. Change only Total 275.00 to Total 225.00. Save revision and extract fields again.",
      ],
      [
        "Approve version 2",
        "Choose Review in Relay, inspect the current source, add a note and approve the return.",
      ],
      [
        "Prove delivery",
        "Back in the ledger, refresh from Relay and collect the approved draft. Recheck the destination. Only version 2 should have a receipt.",
      ],
    ],
  },
  support: {
    title: "Can a bot promise a refund?",
    id: "FD-356",
    intro:
      "Fix a risky answer on the same ticket before you trust a new prompt.",
    steps: [
      [
        "Read the failed rule",
        "Open FD-356 and look for No refund commitment. Run routing graph. Billing can review the request. The draft stays held.",
      ],
      [
        "Compare one change",
        "Choose Compare a prompt fix, Use example fix, Inspect comparison and Run candidate. Check the corrected rule.",
      ],
      [
        "Keep the original",
        "The candidate is a separate test. Return to the app. The original ticket should still be held.",
      ],
      [
        "Verify a different reply",
        "Select FD-418 and draft a reply. Review in Relay, inspect the source, add a note and approve. Refresh and collect in the app. Nothing is emailed.",
      ],
    ],
  },
  devops: {
    title: "Did a rerun fix the cause?",
    id: "demo-86081-1",
    intro: "Separate an observed failure from a guess about why it happened.",
    steps: [
      [
        "Compare attempts",
        "Open build 81 and compare attempt 2. The commit stayed the same. The result changed.",
      ],
      [
        "Look for missing evidence",
        "Open 82. The missing job evidence keeps the report on hold.",
      ],
      [
        "Review a complete run",
        "Select 83, analyze the build and choose Review in Relay. Inspect the source, add a note and approve the report.",
      ],
      [
        "Read it back",
        "Refresh from Relay and collect the report. Recheck the destination. This archives a diagnosis without rerunning any jobs.",
      ],
    ],
  },
  flightdesk: {
    title: "Did the booked seat change?",
    id: "FlightDesk",
    intro:
      "Follow a fictional booking from an incorrect draft to a changed row in a separate SQLite outbox.",
    steps: [
      [
        "Preview before connecting",
        "Select Compare fields. Look for the changed seat, missing cabin and invented upgrade. No key is needed for this step.",
      ],
      [
        "Register FlightDesk",
        "Name the app, register and create a check key. Save it once. In Send traces create a separate trace key for this app.",
      ],
      [
        "Read back a different seat",
        "In the repository, run RELAY_PORT=" +
          (location.port === "11655" ? "11655" : "1655") +
          " .venv/bin/python examples/flightdesk.py --trace --drift. Enter each key privately.",
      ],
      [
        "Open the link it prints",
        "The draft passes. FlightDesk reports a different seat. Inspect its trace and rerun without --drift for a matching row.",
      ],
    ],
  },
  shopify: {
    title: "Who offered this discount?",
    id: "Shopify",
    intro:
      "A draft offers 20% off and switches currencies. Compare it with one product variant from Shopify’s public demo store.",
    steps: [
      [
        "Read the snapshot",
        "The saved Small / Green variant costs 35 CAD. The discount is a deliberate error in the example draft.",
      ],
      [
        "Compare the listing",
        "Select Compare fields. Inspect the changed currency and the extra field.",
      ],
      [
        "Replay a real suggestion",
        "Select Replay Gemini proposal. Review the original response and its token counts. No new prompt is sent.",
      ],
      [
        "Check the correction",
        "Select Use proposal & recheck. Save the report to compare both outcomes. Use the private workspace for a fresh public read.",
      ],
    ],
  },
  huggingface: {
    title: "Does this model do that?",
    id: "Hugging Face",
    intro:
      "An example listing describes BERT as a text generator. Check the recorded Hub revision without downloading the model.",
    steps: [
      [
        "Inspect the source",
        "Read the declared task, library, access and license fields in the saved metadata.",
      ],
      [
        "Find two differences",
        "Compare fields. The task should be fill-mask. The record says nothing about a 128,000 token limit.",
      ],
      [
        "Replay the correction",
        "Select Replay Gemini proposal. Read the suggested listing and its local verdict. The original hold remains visible.",
      ],
      [
        "Recheck the fields",
        "Use proposal & recheck. Export the outcome. Try editing the draft to see why the response only applies to the original input.",
      ],
    ],
  },
  connect: {
    id: "Developer hub",
    title: "Connect a new app",
    intro:
      "Practice uses scripted replies. For real model calls, repeat these steps in the private workspace with hosted Gemini configured.",
    steps: [
      [
        "Choose an agent",
        "Publish a text agent in Agent studio or use the published Parcel support agent in Practice.",
      ],
      [
        "Register the caller",
        "Open Developer hub and register Parcel Desk in the test environment. Get the Python or Node starter kit.",
      ],
      [
        "Keep the key on the server",
        "Create an invocation key for the published version. Use RELAY_CLIENT_KEY in your local client. Never paste a Gemini key into this client.",
      ],
      [
        "Run once and read back",
        "Open Integration guide and download the n8n workflow. Configure Header Auth on both nodes. Run manually and inspect Client requests for a receipt read.",
      ],
    ],
  },
} as const;
export type Lesson = keyof typeof lessons;

const additional = {
  flightdesk: { label: "FlightDesk", focus: "connect" },
  shopify: { label: "Shopify", focus: "source-shopify" },
  huggingface: { label: "Hugging Face", focus: "source-huggingface" },
} as const;
export function canReview(kind: Lesson): kind is keyof typeof apps | "connect" {
  return !(kind in additional);
}
export function label(kind: Lesson) {
  if (kind === "connect") return "Connect";
  if (!canReview(kind)) return additional[kind].label;
  return apps[kind].short;
}
export function destination(kind: Lesson) {
  if (kind === "connect") return "/?view=developer";
  if (!canReview(kind))
    return "/?view=developer&focus=" + additional[kind].focus;
  return appUrl(kind, lessons[kind].id);
}
export function video(kind: Lesson) {
  return (
    "https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-" +
    label(kind).replace(" ", "-") +
    ".mp4"
  );
}
