# Operator console

> This document describes the original automation foundation. See [Relay One](RELAY_ONE.md) for the current AI engineering direction and [AI Projects](PROJECTS.md) for runnable examples.

> Design reference. See the [release notes](RELEASE.md) for implemented behavior and the [runbook](RUNBOOK.md) for commands.

[Home](../README.md) · [Feature scope](FEATURES.md) · [Architecture](ARCHITECTURE.md)

## Design brief

A dispatcher should be able to answer three questions in one view. Which enquiry needs attention? What actually happened? What can I safely do next? Start with a compact operations inbox. Reserve charts for questions that require trends.

## Desktop layout

```text
Relay   /   Demo workspace                     Sandbox    Updated 12 s ago
Operations    Incidents    Connections    Simulation             Settings
──────────────────────────────────────────────────────────────────────────
Enquiries     Last 24 hours      All branches       Search by enquiry ID
Verified 84     Pending 4     Needs review 3     Unknown 2     Coverage 93/95
──────────────────────────────────────────────────────────────────────────
Inbox                         ENQ-1042 · East branch        Needs review
                              CRM owner missing             Assigned to Sam
! 1042  No owner     6m       ────────────────────────────────────────────
? 1041  Stale read   8m       Timeline       Evidence        Investigation
! 1039  Duplicate   12m       09:00   Enquiry recorded              SRC-1
                              09:01   Automation completed          RUN-4
                              09:06   CRM job found, no owner       CRM-7
                              ────────────────────────────────────────────
                              Expected owner   East desk
                              Recorded owner   Unassigned
                              [Investigate]              [Preview change]
```

Illustrative counts only. Coverage reports observed source records against the known source total, separately from outcomes. If the total cannot be established, label coverage unknown.

## Interaction contract

- **Inbox.** Deep-link the selected case, filters and date range. Preserve selection on refresh. Do not reorder a focused row while an operator is reading. Offer a new-results banner.
- **Timeline.** Show source time and received time when they differ. Tag transport status separately from verified outcome. Repeated deliveries collapse under one enquiry with expandable attempts.
- **Evidence.** Compare expected and observed values by field. Show source, revision, age and a permission-aware link. Use text labels and icons as well as color. Never reveal credentials.
- **Investigation.** Lead with facts, then possible causes, missing evidence and the next check. Selecting a citation highlights the observation. Show the deterministic summary if AI is unavailable.
- **Recovery.** Display the exact diff, side effects, current revision, target and expiry. Include a reason field and cancel action. Approval opens a verification state. Do not optimistically mark a write successful.
- **Connections.** Show last complete read, supported actions and scope. Disable actions with a reason when an adapter lacks a capability.
- **Simulation.** Reset only the active demo run. Offer normal, lost response, duplicate delivery, missing destination, owner mismatch and disconnected provider scenarios.

## States that deserve dedicated designs

| State | Copy and action |
| --- | --- |
| Empty workspace | Connect a sandbox or launch a sample run |
| No matches | Clear filters while retaining the selected time range |
| Stale evidence | Show last successful read and disable recovery until refreshed |
| Approval expired | Explain what changed and generate a new preview |
| Provider unavailable | Retain the last observation with its age. Offer a new read |
| Permission denied | Hide restricted evidence and show the required role |
| AI timeout | Keep facts, evidence and manual actions usable |
| New version during review | Preserve the existing comparison and ask the user to load the new revision |

## Implementation and accessibility

Use a restrained neutral palette, tabular numbers and one accent for the primary action. Keep status colors consistent across tables, timeline and reports. Prefer native buttons and tables. Restore focus when a dialog closes. Support keyboard navigation, visible focus, reduced motion and screen-reader announcements for completed actions. Avoid announcing every poll.

On narrow screens, show the inbox first, then a full-width detail screen with a back link that restores filters. Stack comparisons as expected and observed pairs. Test at 390, 768 and 1440 CSS pixels. Poll only visible views and cancel stale responses when selection changes.

## Demonstration script

1. **0–25 seconds.** Open the same enquiry in the form, automation history and CRM. Explain which source proves each fact.
2. **25–55 seconds.** Simulate a successful write with a lost response. Show the warning and the verified CRM job. No duplicate is created.
3. **55–90 seconds.** Switch to a misrouted enquiry. Open the cited evidence and preview a branch correction.
4. **90–115 seconds.** Approve the sandbox change, read it back and show the audit event.
5. **115–135 seconds.** Disconnect the destination. Demonstrate that Relay reports uncertainty and blocks speculative writes.
