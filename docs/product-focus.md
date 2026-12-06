# MedGuard product focus

Date: 2026-09-08. Status: accepted direction; validation and implementation remain in progress.

## Purpose

MedGuard is an outbreak-guidance and care-navigation prototype for Nigerian communities. It is designed to reduce avoidable delay between a reviewed local health warning or relevant symptoms and an appropriate preventive or care action.

The user promise is:

> Show me whether this warning concerns my area, what I should do now, and where I can get appropriate help.

Cholera is the first validated disease pathway because prevention, dehydration, oral rehydration, urgent care, and outbreak-response services form a concrete journey. It is not MedGuard's permanent identity or exclusive disease scope. Once the underlying model is validated, MedGuard can add other infectious diseases pathway by pathway; each one requires its own reviewed sources, guidance, urgency logic, response services, and escalation responsibilities.

Read the [strategy](./strategy.md), supporting [cholera intervention research](./research/cholera-response-product-fit.md), [repository truth audit](./product-truth-audit.md), and [domain language](../CONTEXT.md).

## First audience

The proposed first community members are residents and caregivers in an accessible disease-prone community. Community health workers and local organisations may help deliver or explain the service. Clinical providers, public-health teams, and WASH organisations are response partners rather than generic “stakeholders.”

The first discovery and usability work should occur in an accessible Kwara community. Remote interviews may include people with Borno outbreak-response experience, but MedGuard must not independently deploy in a conflict-affected area. A live pilot requires a local response partner.

The selected channel must follow field research. The Android prototype can support demonstrations. SMS or USSD becomes a pilot channel only when a gateway, sender, budget, consent, opt-out, delivery monitoring, and response owner are operational.

## Focused experience

1. A community member selects an area and tested language or format.
2. MedGuard shows a reviewed health warning with publisher, source, date, evidence status, geographic scope, and freshness.
3. An action guide explains reviewed prevention and immediate-care steps.
4. A structured urgency check identifies danger signs without diagnosing the person.
5. MedGuard identifies a response-partner-verified response point or states honestly that local capability is unknown.
6. The community member may explicitly consent to a minimal care handoff.
7. A response point acknowledges the referral and records limited arrival or follow-up status.
8. An authorised response partner may review community reports and decide whether to escalate them through the existing public-health workflow.

No current matching warning, stale information, unavailable sources, and unverified facilities are distinct states. None of them implies that an area is safe.

## Product boundaries

| Capability | V1 treatment | Reason |
| --- | --- | --- |
| Reviewed warnings, area matching, source, date and expiry | Perfect first | Establishes relevance and trust |
| Reviewed prevention and immediate-care guidance | Perfect first | Connects information to action |
| Structured urgency check | Build for the cholera pathway | Helps recognise danger without diagnosing |
| Verified response-point directory | Build with a partner | A generic nearby clinic is not proof of relevant capability |
| Consented care handoff | Build after the household journey | Connects awareness to an accountable service |
| Meaningful notifications | Keep | Reduces delay after reviewed information is available |
| Community reports | Partner-reviewed pilot only | Unverified observations cannot become public alerts |
| SMS or USSD | Pilot-dependent | Requires operational and response ownership, not only code |
| Weather and air quality | Secondary context | Cannot establish that a disease is present |
| Disease forecasts and risk map | Internal research | Require independent prospective validation |
| Open-ended AI chat | Narrow | Rework into urgency and care navigation |
| Wellness score, steps, BMI, cycle and streaks | Keep in My Health | Useful owner-scoped records, but never evidence for a warning or input to the urgency check |
| Full health records | Defer | A minimal handoff should be validated before EHR ambitions |
| Hardware | Defer | Not required to test the warning-to-care hypothesis |

Personal health tools remain available in My Health. Their data stays owner-scoped and separate from reviewed warnings, community detection, and care urgency. Experimental code and data may remain in Research Lab while being removed from the focused public pathway.

## Research before live use

Interview approximately 15 people:

- Six residents or caregivers.
- Four clinicians, nurses, or community health workers.
- Two surveillance or public-health officers.
- Two WASH or community-organisation representatives.
- One facility administrator.

Ask about the last real warning or diarrhoeal-illness journey: how information arrived, what was unclear, what action occurred, what delayed care, which services were available, and what a facility needed before arrival. Do not ask only whether participants like the interface.

## First evaluation

Use a clearly labelled historical or training warning unless a response partner approves a live exercise. Test whether participants can:

- Identify whether the warning concerns their area.
- Identify the publisher, date, and evidence status.
- Recall the appropriate reviewed action.
- Recognise an urgent symptom scenario.
- Find the verified response point.
- Understand and complete consent for a care handoff.

Also record source-to-delivery delay, stale or wrong-area messages, delivery failure, unavailable care, referral acknowledgement, and reasons for trust or distrust. A small usability pilot cannot prove outbreaks prevented or lives saved.

## Rule for future additions

Add a feature only when evidence shows that it improves the ability to receive, understand, act on, or coordinate a response to a reviewed health warning or urgent symptom scenario. Record the user problem, accountable response owner, and expected measure before implementation.
