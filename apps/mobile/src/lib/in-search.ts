import { createContext } from "react";

/** Whether a page is in Search's stack, which shares the Recipes tab's pages but adds nothing. */
export const InSearchContext = createContext(false);
