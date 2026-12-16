// REC13B-W: one normal application. Implemented features are on unless a build explicitly turns one off.

/** Exercise Safety Check screen and its entry points (post-onboarding card, Health Records row). */
export const EXERCISE_SAFETY_CHECK_ENABLED = process.env.EXPO_PUBLIC_EXERCISE_SCREENING !== "false";

/** STEP 5E personalised recommendations, food camera and v3 health profile (on unless explicitly disabled). */
export const RECOMMENDATIONS_V3_ENABLED = process.env.EXPO_PUBLIC_RECOMMENDATIONS_V3 !== "false";

/** The urgent-care sentence in the concerning-symptom warning (clinical decision D-10). */
export const EXERCISE_SAFETY_URGENT_CARE_LINE_ENABLED = false;
