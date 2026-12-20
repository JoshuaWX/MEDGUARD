export interface FaqItem {
  question: string;
  answer: string;
}

export const faqItems: FaqItem[] = [
  {
    question: 'What is MedGuard?',
    answer: 'MedGuard is a Nigeria-first training prototype that connects a reviewed infectious-disease warning to local guidance, a non-diagnostic urgency check, verified response points and a consented handoff. It starts with a historical 2017 Kwara cholera replay and does not diagnose illness or replace a clinician.',
  },
  {
    question: 'Is MedGuard a live outbreak alert?',
    answer: 'No. There is no live pilot yet. The current build replays WHO’s documented 2017 Kwara cholera outbreak as a training scenario, and nothing in the prototype publishes a live warning or claims an outbreak is happening now.',
  },
  {
    question: 'What does the Kwara training replay show?',
    answer: 'Select Ilorin West, inspect the dated 2017 warning and its five-LGA scope, read the reviewed action guide, run a danger-sign scenario, choose the synthetic training response point, and send a consented training referral for acknowledgement.',
  },
  {
    question: 'Who is MedGuard for?',
    answer: 'Households and caregivers in Nigerian communities, community health workers, and the public-health, WASH, clinical and response partners who would review content and own a real response in a pilot.',
  },
  {
    question: 'Does MedGuard diagnose illness?',
    answer: 'No. The urgency check uses fixed, reviewed rules to point to normal monitoring, same-day care, urgent care or emergency help. It explains that symptoms can have several causes, and AI cannot diagnose or lower the result. For a life-threatening emergency in Nigeria, call 112.',
  },
  {
    question: 'How do I try the Android prototype?',
    answer: 'Join the waitlist for updates, or open the Android prototype folder on Google Drive from the download section. It is an Android APK for testing, not a Play Store release. Review Android’s install prompt before installing.',
  },
  {
    question: 'How can my organisation get involved?',
    answer: 'Send a pilot inquiry describing your community, clinical review, response service or research contribution. MedGuard has no formal institutional partners yet and is looking for one accountable response partner to test a bounded historical scenario responsibly.',
  },
];

export const faqJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: faqItems.map((item) => ({
    '@type': 'Question',
    name: item.question,
    acceptedAnswer: { '@type': 'Answer', text: item.answer },
  })),
};
