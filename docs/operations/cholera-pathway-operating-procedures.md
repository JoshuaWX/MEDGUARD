# Cholera pathway operating procedures

Status: draft for the historical Kwara training exercise. This document is not approval for a live pilot.

## Ownership

Every live operating window needs named people for these responsibilities:

| Responsibility | Minimum qualification | Must be named before live use |
| --- | --- | --- |
| Warning reviewer | Participating public-health reviewer | Yes |
| Action-guide reviewer | Qualified clinical reviewer | Yes |
| Response-point coordinator | Authorized facility or response-service operator | Yes |
| Delivery monitor | Partner operator with provider-console access | Yes |
| Privacy and safeguarding lead | Person accountable for incident and deletion requests | Yes |
| Failure-response owner | Operator reachable throughout the delivery window | Yes |

MedGuard operators cannot assume any government, clinical, laboratory, WASH, or telecom responsibility that has not been formally accepted.

## Publishing a warning

1. Record the official notice or organization-assigned partner report as a source candidate. Keep its original URL, publisher date, fetch time, and latest check result.
2. A health reviewer checks the source and marks it accepted or rejected. A community report never becomes a source automatically.
3. Attach the current action-guide version. A qualified reviewer records clinical approval and a meaningful review note.
4. Write the warning in plain language. State the evidence kind, state, exact LGA scope when the source provides one, publisher, publication date, validity window, and the action guide.
5. A permitted reviewer publishes it. The system must reject publication when the source, guide, scope, reviewer, approval time, or future expiry is missing.
6. Verify one included and one excluded location before enabling delivery.
7. Withdraw incorrect or superseded warnings immediately. Let the warning expire if no accountable reviewer renews it.

“No current reviewed warning” must never be described as proof that an area is safe.

## Verifying a response point

1. A facility coordinator records the response point’s real name, location, contact route, and only the cholera capabilities currently available.
2. Confirm the service directly with an authorized operator. Search-engine map results do not count as verification.
3. Verify the point for a short, explicit period. Point verification and capability availability share the same expiry.
4. Suspend the listing immediately when a service closes, runs out of the stated capability, stops accepting referrals, or cannot be reached.
5. Reconfirm before expiry. An expired or unverified point must not appear as a prepared service.

## Handling a care handoff

1. The person completes the deterministic urgency check. AI may explain but cannot lower its outcome.
2. Only a verified account can request a handoff. Show the destination, limited fields, consent version, and expiry before submission.
3. Send only the urgency result, relevant structured answers, selected response point, referral code, and optional contact detail approved for that handoff.
4. The response point explicitly acknowledges or declines. Do not imply acceptance while the status is submitted.
5. If acknowledged, record arrival only when the operator confirms it. Close the handoff after the limited pathway finishes.
6. If the handoff expires or delivery fails, show the failure plainly and provide the reviewed alternative route. Do not silently retry to another organization.

The handoff is not a medical record and must not include unrelated My Health data.

## Reviewing a community report

1. Label every report unverified and keep it in the assigned organization’s private queue.
2. A health reviewer may move it to review, reject it, or escalate it for partner investigation.
3. Escalation is not outbreak confirmation. Record response acknowledgement separately.
4. Never publish the report, change a public warning, or alter an outbreak score automatically.
5. Remove unnecessary identifying or health details under the approved retention procedure.

## Failure handling

| Failure | Required product state | Operator response |
| --- | --- | --- |
| Official source unavailable | Source unavailable; retain last reviewed item only with its original expiry | Investigate the feed and record last-check failure. Do not extend validity automatically. |
| Warning expired | Remove from active warnings and notification eligibility | Reviewer renews from current evidence or lets it remain expired. |
| Response point stale or unavailable | Remove from prepared recommendations | Coordinator confirms, suspends, or replaces it through an approved route. |
| Handoff unacknowledged | Submitted, not accepted | Escalate to the named response owner and show an alternative care route. |
| SMS/USSD provider unavailable | Delivery failed or unavailable | Stop claiming delivery, notify the delivery monitor, and preserve the in-app route. |
| Suspected privacy incident | Contain and record incident | Privacy lead follows the approved incident plan and partner notification duties. |
| Immediate danger | Emergency guidance | Direct the person to Nigeria’s emergency number 112 and urgent care; do not wait for the partner console. |

## Retention and deletion decisions still required

Before live use, the participating partner and privacy lead must approve specific retention periods for care handoffs, handoff events, community reports, partner audit records, optional contact details, and source-review evidence. They must also approve identity verification, deletion-request handling, lawful basis, access review, breach response, and secure export rules under the Nigeria Data Protection Act.

No placeholder retention period in code or a training exercise counts as that approval.
