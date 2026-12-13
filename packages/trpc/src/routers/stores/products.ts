import { TRPCError } from "@trpc/server";

import type {
  ResolvedProductLink,
  StoreCandidate,
  StoreProductChoice,
} from "@norish/shared/contracts";
import {
  createManualProduct,
  getStoreProductById,
  listStoreProducts,
  resolveProductLink,
  setPackSizeByHand,
  updateManualProduct,
  upsertProductLink,
  upsertReadProduct,
} from "@norish/db/repositories/store-products";
import { getStoreById } from "@norish/db/repositories/stores";
import { searchStore } from "@norish/queue/store-lookup/lookup";
import {
  findIngredientFor,
  resolveIngredient,
  writeResolved,
} from "@norish/shared-server/ingredients/resolver";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { stores } from "@norish/shared-server/realtime/stores";
import {
  StoreProductChoiceSchema,
  StoreProductLinkLookupSchema,
  StoreProductManualCreateSchema,
  StoreProductManualUpdateSchema,
  StoreProductsListInputSchema,
  StoreShopSearchSchema,
} from "@norish/shared/contracts/zod";
import { orderBySuggestion } from "@norish/shared/lib/product-link";
import { resolveSearchAddress } from "@norish/shared/lib/search-address";
import { urlHost } from "@norish/shared/lib/url-host";

import { authedProcedure } from "../../middleware";
import { router } from "../../trpc";
import { priceTheList } from "./pricing";
import { assertStoreAccess } from "./stores-helpers";

const listProducts = authedProcedure
  .input(StoreProductsListInputSchema)
  .query(async ({ ctx, input }) => {
    await assertStoreAccess(ctx, input.storeId);

    return listStoreProducts(input.storeId);
  });

/**
 * What one Store has learned the Ingredient a grocery name resolves to means.
 * `groceryPrices` answers only for the Store each grocery sits under, so a
 * panel where the shopper has selected another Store has nowhere else to read
 * its link from. A single indexed row: no shop is visited, no lookup is
 * queued, and a name Norish does not know is answered with nothing.
 */
const linkFor = authedProcedure
  .input(StoreProductLinkLookupSchema)
  .query(async ({ ctx, input }): Promise<ResolvedProductLink | null> => {
    await assertStoreAccess(ctx, input.storeId);
    const ingredient = await findIngredientFor(ctx.householdId, input.name);

    return ingredient ? resolveProductLink(input.storeId, ingredient.ingredientId) : null;
  });

/**
 * What every Grocery on the household's list costs, as its Store last knew.
 * Read on the list, so staleness is noticed exactly where somebody is
 * shopping and nowhere else.
 */
const groceryPrices = authedProcedure.query(async ({ ctx }) => priceTheList(ctx));

const createProduct = authedProcedure
  .input(StoreProductManualCreateSchema)
  .mutation(async ({ ctx, input }) => {
    await assertStoreAccess(ctx, input.storeId);

    const product = await createManualProduct(input);

    log.info({ userId: ctx.user.id, storeId: input.storeId }, "By-hand store product created");
    void stores.publish("productUpdated", { product }, { householdId: ctx.householdId });

    return product;
  });

/** A by-hand edit that changed no row: the product left the household, or a page wrote it and only
 * a by-hand price is a person's to change. */
function unchangedProduct(existing: { isManual: boolean }) {
  return existing.isManual
    ? new TRPCError({ code: "NOT_FOUND", message: "Product not found" })
    : new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Only a by-hand product can be edited",
      });
}

const updateProduct = authedProcedure
  .input(StoreProductManualUpdateSchema)
  .mutation(async ({ ctx, input }) => {
    const existing = await getStoreProductById(input.id, ctx.householdId);

    if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found" });

    const product = await updateManualProduct(ctx.householdId, input);

    if (!product) throw unchangedProduct(existing);
    void stores.publish("productUpdated", { product }, { householdId: ctx.householdId });

    return product;
  });

/**
 * Search a Store's own shop for a term the user chose, and offer what it
 * answers. The visit is paced through the same chain the lookup queue uses,
 * so the picker cannot race the queue at the same shop.
 */
const searchShop = authedProcedure
  .input(StoreShopSearchSchema)
  .query(async ({ ctx, input }): Promise<{ candidates: StoreCandidate[]; answered: boolean }> => {
    await assertStoreAccess(ctx, input.storeId);
    const store = await getStoreById(input.storeId, ctx.householdId);

    if (!store?.searchAddress) return { candidates: [], answered: false };

    // The same paced visit the lookup queue makes, so the picker cannot race
    // the queue at the same shop. Whether the shop answered at all travels
    // with the answer: a shop that is down has not said it stocks nothing.
    const { candidates, answered } = await searchStore(store.searchAddress, input.term);
    // What the lookup's Decision said about these products, kept with the
    // Miss for this name (ADR-0035): the offered list is ordered by it, most
    // likely first. One indexed row, no request.
    const ingredient = await findIngredientFor(ctx.householdId, input.term);
    const link = ingredient
      ? await resolveProductLink(input.storeId, ingredient.ingredientId)
      : null;
    const ranking = link?.product ? null : (link?.suggestion ?? null);
    const offered = orderBySuggestion(candidates, ranking);

    log.info(
      {
        userId: ctx.user.id,
        storeId: input.storeId,
        count: candidates.length,
        answered,
        ranked: ranking !== null,
      },
      "Searched a shop for the picker"
    );

    return { candidates: offered, answered };
  });

function hostOf(address: string | null | undefined): string | null {
  if (!address) return null;
  const url = resolveSearchAddress(address, "term");

  return URL.canParse(url) ? urlHost(url) : null;
}

/**
 * A search result the picker offered is a page of the Store's own shop. The
 * server never saw the search that produced it, so the one thing it can hold
 * the page to is the shop: the host of the Store's Search Address or website.
 */
async function assertCandidateIsTheShops(
  householdId: string,
  storeId: string,
  pageUrl: string
): Promise<void> {
  const store = await getStoreById(storeId, householdId);
  const shop = hostOf(store?.searchAddress) ?? hostOf(store?.website);
  const page = hostOf(pageUrl);

  if (!shop || !page || (page !== shop && !page.endsWith(`.${shop}`))) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Not a page of this Store's shop" });
  }
}

/**
 * A by-hand price, written as the shopper's own: a new product for a name
 * nobody typed a price for before, and the same product corrected where the
 * shopper typed over one they made earlier. A correction is not a second
 * product, or the Store's shelf would fill with every price they ever typed.
 * A product read from a page is never edited this way — the field mints a
 * fresh id for a price typed over one of those, and the correction keeps the
 * Sale, the deal's words, the size and the pack of the product it corrects:
 * the shopper is correcting that product, not describing a new one.
 */
async function writeManualProduct(
  householdId: string,
  storeId: string,
  choice: Extract<StoreProductChoice, { kind: "manual" }>
) {
  const existing = choice.id ? await getStoreProductById(choice.id, householdId) : null;

  if (!existing) {
    return createManualProduct({
      id: choice.id,
      storeId,
      name: choice.name,
      price: choice.price,
      currency: choice.currency,
      size: choice.size ?? null,
      pageUrl: choice.pageUrl ?? null,
      pack: choice.pack ?? null,
      regularPrice: choice.regularPrice ?? null,
      dealWords: choice.dealWords ?? null,
    });
  }
  if (existing.storeId !== storeId) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Product not found in this store" });
  }
  const updated = await updateManualProduct(householdId, {
    id: existing.id,
    name: choice.name,
    price: choice.price,
    currency: choice.currency,
    size: choice.size ?? null,
    pageUrl: choice.pageUrl ?? null,
    pack: choice.pack,
    regularPrice: choice.regularPrice,
    dealWords: choice.dealWords,
  });

  if (!updated) throw unchangedProduct(existing);

  return updated;
}

/**
 * What the picker decided a grocery name means. Nothing is written until the
 * grocery panel's own Save calls this: tapping around in a picker never
 * changes what the household sees. Last writer wins — the last human to
 * choose is right.
 */
const chooseProduct = authedProcedure
  .input(StoreProductChoiceSchema)
  .mutation(async ({ ctx, input }): Promise<ResolvedProductLink | null> => {
    await assertStoreAccess(ctx, input.storeId);

    let storeProductId: string | null = null;

    if (input.choice.kind === "product") {
      const product = await getStoreProductById(input.choice.storeProductId, ctx.householdId);

      if (!product || product.storeId !== input.storeId) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Product not found in this store" });
      }
      storeProductId = product.id;
    }

    if (input.choice.kind === "candidate") {
      const { candidate } = input.choice;

      // A candidate came from the Store's own shop, so its page is on that
      // shop's host. Anything else is not a product page Norish will read and
      // refresh on the household's behalf.
      await assertCandidateIsTheShops(ctx.householdId, input.storeId, candidate.url);
      const product = await upsertReadProduct({
        storeId: input.storeId,
        name: candidate.name,
        pageUrl: candidate.url,
        price: candidate.price,
        currency: candidate.currency,
        size: candidate.size ?? null,
        pack: candidate.pack ?? null,
        regularPrice: candidate.regularPrice ?? null,
        dealWords: candidate.dealWords ?? null,
      });

      storeProductId = product.id;
      void stores.publish("productUpdated", { product }, { householdId: ctx.householdId });
    }

    if (input.choice.kind === "manual") {
      const product = await writeManualProduct(ctx.householdId, input.storeId, input.choice);

      storeProductId = product.id;
      void stores.publish("productUpdated", { product }, { householdId: ctx.householdId });
    }

    // A Pack Size the shopper set is the last word for whichever product the
    // choice resolved to; cleared, the product reads its own size words again.
    if (storeProductId && input.pack !== undefined) {
      const product = await setPackSizeByHand(ctx.householdId, storeProductId, input.pack);

      if (!product) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found" });
      void stores.publish("productUpdated", { product }, { householdId: ctx.householdId });
    }

    // The choice is about the food the grocery names, so every spelling of it
    // at this Store is priced by it (ADR-0037).
    const ingredient = await writeResolved(
      () => resolveIngredient(input.name, { userId: ctx.user.id, householdId: ctx.householdId }),
      async (resolved) => {
        if (resolved) await upsertProductLink(input.storeId, resolved.ingredientId, storeProductId);

        return resolved;
      }
    );

    if (!ingredient) return null;
    const link = await resolveProductLink(input.storeId, ingredient.ingredientId);

    if (link) void stores.publish("linkUpdated", { link }, { householdId: ctx.householdId });

    return link;
  });

export const storeProductProcedures = router({
  groceryPrices,
  linkFor,
  listProducts,
  createProduct,
  updateProduct,
  searchShop,
  chooseProduct,
});
