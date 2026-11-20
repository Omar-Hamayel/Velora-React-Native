// Release gates. Both are DISABLED by default and must stay disabled until the clinical wording, consent text
// and privacy requirements are approved (see VELORA_EXERCISE_SCREENING_DECISION_REGISTER.md: D-03, D-10, P1-P3).
// They are compile-time constants on purpose: no runtime/remote switch can expose an unapproved questionnaire.

/** Exercise Safety Check screen and its entry points (post-onboarding card, Health Records row). */
export const EXERCISE_SAFETY_CHECK_ENABLED = false;

/** The urgent-care sentence in the concerning-symptom warning (clinical decision D-10). */
export const EXERCISE_SAFETY_URGENT_CARE_LINE_ENABLED = false;
