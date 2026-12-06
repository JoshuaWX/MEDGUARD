# MedGuard strategy

Date: 2026-09-08. Status: accepted strategic direction; field validation is the next milestone.

## Vision

**A Nigeria where every community can access good healthcare when it is needed, regardless of language, phone type, location, or income.**

## Mission

**MedGuard helps people reach appropriate healthcare earlier by turning reviewed outbreak information and urgent symptom concerns into locally relevant action guides, non-diagnostic urgency checks, and verified routes to care. We are starting with cholera, proving the pathway in one community, and then expanding disease by disease.**

The vision is intentionally broader than the first product. MedGuard does not claim that software alone creates good healthcare. Its role is to reduce the information, navigation, and coordination barriers between a community member and the qualified services responsible for care.

## The promise

When an infectious-disease threat concerns a community, MedGuard should answer three practical questions:

1. Does this concern my area?
2. What can I safely do now?
3. Where can I get the right help if it is needed?

MedGuard is successful only when the answer leads to an appropriate action. Publishing another alert or displaying another risk score is not enough.

## The problem we own

Nigeria does not have only an information shortage. The harder problem is the gap between available information and a person's ability to act on it.

A warning may be credible but too broad, hard to understand, delivered through a channel people do not use, or disconnected from a prepared service. A person with symptoms may still not know whether the situation is urgent or whether a nearby facility can provide the relevant response. A facility may receive no useful notice before that person arrives.

MedGuard owns this last-mile coordination gap. Government and qualified response organisations retain responsibility for official outbreak declarations, laboratory confirmation, diagnosis, treatment, vaccination, surveillance, and WASH infrastructure.

## What we are building first

Cholera is MedGuard's first complete disease pathway. It provides a concrete journey that can be reviewed and tested:

1. A response partner approves a local warning, its geographic scope, and its active period.
2. MedGuard delivers the warning in a tested language and format.
3. The warning carries reviewed prevention and immediate-care guidance.
4. A structured urgency check identifies danger signs without naming a diagnosis.
5. MedGuard directs the person to a currently verified response point or says honestly when capability is unknown.
6. With explicit consent, a minimal care handoff can be sent to that response point.
7. The response point acknowledges the handoff and records a limited operational outcome.
8. Partners review delivery failures, unavailable services, and unverified community reports to improve the response.

This is more than healthcare access and less than replacing the health system. MedGuard makes an existing response easier to understand, reach, and coordinate.

## What MedGuard is not

- Not a diagnostic chatbot or an AI doctor.
- Not a wellness score, fitness metric, or health record presented as outbreak evidence. Existing owner-scoped tools remain available in My Health, outside the warning and urgency pathway.
- Not another unfiltered health-news feed.
- Not a nationwide surveillance authority.
- Not a substitute for clinical providers, public-health agencies, WASH programmes, or emergency services.
- Not a promise that SMS, USSD, a facility, or a response partner is available before those operations are verified.

## Who it serves and who makes it work

The primary beneficiary is a resident or caregiver in a community affected by an infectious-disease threat, especially where access to clear information and appropriate care is uneven.

The service becomes operational through response partners:

- Community organisations and health workers help test language, trust, and delivery.
- Clinical providers review urgency and care guidance and receive appropriate referrals.
- Public-health teams approve warning scope and escalation procedures.
- WASH organisations connect prevention guidance to real local support.
- Telecom operators enable SMS or USSD only when a funded pilot requires them.

Community access should remain free during pilots. The initial funding model is institutional: grants and approved deployments with public-health, humanitarian, healthcare, or telecom partners. That model is a hypothesis to validate, not a settled business claim.

## Why this approach is worth testing

Most adjacent products solve only part of the journey: publishing health information, enabling a medical consultation, locating a facility, or collecting surveillance data. MedGuard's hypothesis is that more value comes from connecting the parts while keeping their boundaries visible:

**Reviewed warning -> area relevance -> action guide -> urgency check -> verified response point -> consented handoff -> partner acknowledgement**

The differentiator is not the use of AI. It is a complete, accountable path from information to action. AI may help with translation, summarisation, or internal research only where a reviewed workflow can control the result.

## North-star measure

**Appropriate action completion:** the proportion of people reached through a reviewed warning or urgency pathway who correctly understand its relevance and complete the appropriate next action in a partner-approved scenario or pilot.

Supporting measures include:

- Whether people recognise the publisher, date, area, and evidence status.
- Time from partner approval to successful delivery.
- Recognition of urgent danger signs.
- Successful navigation to a verified response point.
- Handoff acknowledgement when consent is given.
- Wrong-area, stale, duplicate, or failed messages.
- Unavailable or incorrectly described services.
- Reasons for trust, refusal, opt-out, or abandonment.
- Privacy, safety, or escalation incidents.

A small pilot will not be used to claim lives saved, outbreaks prevented, diagnostic accuracy, or national impact.

## Delivery plan

### Phase 0: Make the current prototype honest

- Remove disease language created only from weather, season, or an unvalidated model from the main user journey.
- Keep existing wellness, activity, cycle, and record tools in My Health while removing them from warning, community-detection, and urgency logic.
- Replace open-ended diagnostic framing with reviewed urgency and care navigation.
- Mark generic facilities as unverified until a response partner confirms capability.
- Remove claims that authorities were alerted or SMS was sent unless those operations actually occurred.

**Exit gate:** every visible claim accurately describes a working capability or is plainly labelled as experimental.

### Phase 1: Understand the real warning-to-care journey

- Interview residents, caregivers, clinicians, community health workers, public-health officers, WASH organisations, and facility administrators.
- Begin in an accessible Kwara community; seek remote Borno insight only through experienced organisations.
- Study the last real warning or diarrhoeal-illness journey, not opinions about a mock-up.
- Identify one controllable failure in the journey and the organisation responsible for responding.

**Exit gate:** evidence of a repeated problem MedGuard can influence, a defined community, and at least one credible response-partner candidate.

### Phase 2: Co-design the cholera pathway

- Agree on warning sources, review ownership, language, expiry, and geographic granularity.
- Review prevention, immediate-care, danger-sign, referral, and consent content.
- Verify response points and document what each can actually provide.
- Define the handoff, acknowledgement, safeguarding, and escalation process.
- Choose the delivery channel from field evidence; do not assume SMS or USSD is necessary.

**Exit gate:** the complete pathway and its failure states are approved for a training exercise by the accountable reviewers.

### Phase 3: Test comprehension and operations

- Run a clearly labelled historical or training scenario.
- Test whether community members can understand, act, and find care without coaching.
- Rehearse delivery, referral acceptance, unavailable-service handling, and reporting with partners.
- Revise the product and operating procedure together.

**Exit gate:** agreed usability and safety targets are met, and the response partner can handle the expected workflow.

### Phase 4: Run one bounded community pilot

- Obtain partner, data-protection, safeguarding, and any required ethics or government approvals.
- Use a defined community, period, channel, response team, and capacity limit.
- Measure reach, comprehension, appropriate action, care-navigation completion, trust, failure, and cost.
- Publish honest findings, including negative results and operational limitations.

**Exit gate:** evidence that the pathway is useful, safe, operationally manageable, and worth improving or expanding.

### Phase 5: Expand carefully

A new disease enters MedGuard only when all of the following exist and have been reviewed together:

1. A credible warning source and review owner.
2. A disease-specific action guide.
3. Safe urgency and escalation logic.
4. Verified response services.
5. A partner-approved operating and measurement plan.

The platform may expand nationally over time; its claims expand only as fast as its verified pathways and partner capacity.

## The next 30 days

1. Align the mobile prototype and website with the product boundaries in Phase 0.
2. Recruit and conduct the first 15 discovery interviews using the pilot discovery guide.
3. Map the current warning-to-care journey and identify its most consequential controllable break.
4. Shortlist one Kwara community and response-partner configuration for co-design.
5. Convert the findings into a reviewed cholera training scenario and a tightly scoped pilot proposal.

Funding should be requested for this evidence-building milestone: community research, clinical and public-health review, response-point verification, partner operations, appropriate delivery channels, safeguarding, and pilot evaluation. It should not be pitched as funding for a nationwide launch.

## Decision rule

**No warning without an action pathway. No pathway without an accountable response partner. No expansion without evidence from the previous step.**
