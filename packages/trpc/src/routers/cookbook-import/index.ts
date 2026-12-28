import { router } from "../../trpc";
import { cookbookImportProcedures } from "./cookbook-import";
import { cookbookImportSubscriptions } from "./subscriptions";

/** Two-phase EPUB / PDF cookbook importer router. */
export const cookbookImportRouter = router({
  ...cookbookImportProcedures._def.procedures,
  ...cookbookImportSubscriptions._def.procedures,
});
