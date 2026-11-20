import { createContext } from "react";

/**
 * Whether the current screen is actually revealed to the user: false while the launch splash or a
 * screen-transition overlay covers it (screens stay mounted underneath). Impression tracking only
 * runs when this is true. Defaults to true outside the App shell (tests, isolated components).
 */
export const ScreenVisibleContext = createContext(true);
