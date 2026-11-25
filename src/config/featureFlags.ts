// The local launcher opts into the screening UI together with the local Backend/Agent policy.

/** Exercise Safety Check screen and its entry points (post-onboarding card, Health Records row). */
export const EXERCISE_SAFETY_CHECK_ENABLED = process.env.EXPO_PUBLIC_EXERCISE_SCREENING === "true";

/** The urgent-care sentence in the concerning-symptom warning (clinical decision D-10). */
export const EXERCISE_SAFETY_URGENT_CARE_LINE_ENABLED = false;
