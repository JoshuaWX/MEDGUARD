export interface FaqItem {
  question: string;
  answer: string;
}

export const faqItems: FaqItem[] = [
  {
    question: 'What is MedGuard?',
    answer: 'MedGuard is a health app being built in Nigeria. It takes a reviewed warning about an infectious disease, such as cholera, and shows people in the affected area what to do and where to get help. The current build is a training prototype. It uses the 2017 Kwara cholera outbreak as a practice scenario.',
  },
  {
    question: 'Is MedGuard sending live outbreak alerts?',
    answer: 'No. There is no live pilot yet. The app replays the 2017 Kwara cholera report from WHO as a training exercise. Nothing in it sends a live warning or says an outbreak is happening now.',
  },
  {
    question: 'What can I try in the Kwara replay?',
    answer: 'Pick Ilorin West, read the dated 2017 warning and the five LGAs it names, open the action guide, answer a danger-sign scenario, choose the training response point and send a training referral with your consent.',
  },
  {
    question: 'Who is MedGuard for?',
    answer: 'Families and caregivers in Nigerian communities, community health workers, and the public health, water and sanitation, clinical and emergency staff who would review the content and handle real referrals in a pilot.',
  },
  {
    question: 'Does MedGuard diagnose illness?',
    answer: 'No. The care check uses fixed rules built from standard public health guidance, and it still needs independent clinical review before any live pilot. It points to one of four levels: keep watching, see a doctor today, go to urgent care or get emergency help. It also explains that the symptoms can have other causes. AI can explain the result but cannot change it or make a diagnosis. In a life-threatening emergency in Nigeria, call 112.',
  },
  {
    question: 'How do I try the Android app?',
    answer: 'Join the waitlist for updates, or open the Android prototype folder on Google Drive from the download section. It is an APK for testing, not a Play Store release. Check the Android install prompt before you install it.',
  },
  {
    question: 'How can my organisation get involved?',
    answer: 'Send a pilot inquiry and tell us about your community, clinical review, response service or research. MedGuard has no formal institutional partners yet. We are looking for one partner who can take responsibility for response, so we can test the 2017 scenario safely.',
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
