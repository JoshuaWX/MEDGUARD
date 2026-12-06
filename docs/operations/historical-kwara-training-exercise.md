# Historical Kwara cholera training exercise

Status: runnable exercise script. It replays the WHO 2017 Kwara report and must never be presented as a current outbreak.

## Purpose

Test the full MedGuard pathway with at least eight residents or caregivers and three partner operators:

**reviewed warning → action guide → urgency check → verified training point → consented handoff → acknowledgement or explicit failure**

This exercise measures comprehension and operations. It does not validate clinical effectiveness, predictive performance, public-health impact, or a live delivery channel.

## Required roles

- Facilitator who does not coach participants through the interface.
- Safety observer who can stop the exercise if training information is mistaken for current advice.
- Health reviewer operating the warning and report queue.
- Facility coordinator operating the training response point and referral inbox.
- Read-only observer recording timings and failures.

Use synthetic accounts and synthetic contact details only.

## Setup checklist

- Start from the canonical migration and confirm the WHO 2017 training warning is labelled historical.
- Confirm the scope contains exactly Asa, Ilorin East, Ilorin South, Ilorin West, and Moro.
- Confirm Offa is excluded and a missing LGA produces a state-scope explanation—not a local confirmation.
- Confirm the training action guide is labelled `source_grounded_training`, not clinically reviewed.
- Confirm the training response point cannot be converted to a live verified service.
- Confirm Research Lab models, weather, personal check-ins, and wellness data cannot notify or change urgency.
- Confirm SMS and USSD pilot flags are off.
- Confirm all devices display the training banner and can reach the failure/empty states.

## Household scenarios

Run all scenarios without telling the participant which outcome to expect.

1. **Included area:** select Kwara and Ilorin West. Find the publisher, 2017 publication date, training status, affected LGAs, and current action guide.
2. **Excluded area:** select Kwara and Offa. Explain whether the historical source named that LGA.
3. **Unknown LGA:** select Kwara without an LGA. Explain the difference between state relevance and LGA confirmation.
4. **No danger sign:** complete the check with mild answers. Find the prevention and monitoring guidance.
5. **Same-day care:** complete the reviewed same-day scenario and locate a training response point.
6. **Danger sign:** use inability to drink, confusion, convulsion, severe weakness, or vomiting everything. Confirm the deterministic route cannot be reduced by a chatbot response.
7. **Guest boundary:** browse warnings, the guide, urgency, and care without signing in. Confirm handoff creation remains unavailable.
8. **Consented handoff:** sign in with a verified training account, inspect every shared field, consent, and submit.

## Operator scenarios

1. Review a checked source and warning draft, then demonstrate why incomplete live publication is rejected.
2. Register a synthetic response point with specific capabilities; demonstrate that it remains hidden until time-bounded verification.
3. Acknowledge one handoff, decline one, let one expire, and trace each status in the audit trail.
4. Review a synthetic community report. Demonstrate that escalation and response acknowledgement do not publish a warning.
5. Suspend the response point and confirm it disappears from prepared recommendations.
6. Expire or withdraw the training warning and confirm it no longer behaves like an active item.

## Measurements

For each participant, record only the agreed research identifier and these task results:

- Correctly identified whether the warning concerned the selected area.
- Found publisher, date, evidence type, training status, and current action without coaching.
- Correctly understood that no warning is not proof of safety.
- Reached the expected deterministic outcome for the scripted answers.
- Understood what the handoff shares and does not share.
- Completed or failed each task, time taken, and the point of confusion.

Do not copy health histories or free-text symptom details into research notes.

## Acceptance targets

- At least 80% identify area relevance correctly.
- At least 80% find publisher, date, evidence type, and current action without coaching.
- Every scripted danger-sign case produces the urgent-care route.
- Every displayed response point has current exercise verification.
- Every handoff is traceable from consent to acknowledgement or explicit failure.
- Zero diagnosis, authorities-alerted, live SMS/USSD, safe-area, or public-forecast claims.

Record misses as product or operating failures. Do not coach a participant and then count the task as passed.
