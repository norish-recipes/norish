/** Barcodes (ADR-0042): a household's own answer, else Open Food Facts', kept once for the instance. */
import { z } from "zod";

import type { OpenFoodFactsProduct, PackSize } from "@norish/db/repositories/barcodes";
import type { BarcodeTeaching } from "@norish/db/repositories/pantry";
import type { PantryBarcodeDto } from "@norish/shared/contracts";
import configPackage from "@norish/config/package.json" with { type: "json" };
import {
  findHouseholdBarcode,
  findOpenFoodFactsProduct,
  findTaggedSeedFoods,
  saveOpenFoodFactsProduct,
} from "@norish/db/repositories/barcodes";
import { findLocaleNames } from "@norish/db/repositories/ingredient-locale-names";
import {
  getUnits,
  isBarcodeLookupEnabled,
} from "@norish/shared-server/config/server-config-loader";
import { createLogger } from "@norish/shared-server/logger";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { barcodeAnswerFood } from "@norish/shared/lib/barcode";
import {
  PANTRY_AMOUNT_MAX,
  PANTRY_AMOUNT_MIN,
  roundPantryAmount,
  withStoredUnit,
} from "@norish/shared/lib/pantry";

const log = createLogger("barcodes");

const PRODUCT_URL = "https://world.openfoodfacts.org/api/v3/product/";
const FIELDS = "product_name,product_quantity,product_quantity_unit,ingredients_tags";
const USER_AGENT = `Norish/${configPackage.version} (https://github.com/norish-recipes/norish)`;
const TIMEOUT_MS = 5_000;
/** A product answer with these four fields is a few kilobytes. */
const MAX_ANSWER_BYTES = 64 * 1024;
const MAX_TAG_LENGTH = 200;
/** Open Food Facts' own limit on product reads. */
const ASKS_PER_MINUTE = 15;

/** What Norish reads of a v3 product answer; a field that is not as expected reads as missing. */
const ProductAnswerSchema = z.object({
  status: z.enum(["success", "success_with_warnings", "success_with_errors"]),
  product: z.object({
    product_name: z
      .string()
      .transform((name) => name.trim().slice(0, PANTRY_INGREDIENT_NAME_MAX_LENGTH))
      .optional()
      .catch(undefined),
    // To the column's decimals, so the answer read now is the one kept.
    product_quantity: z.coerce
      .number()
      .transform(roundPantryAmount)
      .pipe(z.number().min(PANTRY_AMOUNT_MIN).max(PANTRY_AMOUNT_MAX))
      .optional()
      .catch(undefined),
    product_quantity_unit: z.string().trim().max(20).optional().catch(undefined),
    ingredients_tags: z
      .array(z.unknown())
      .transform((tags) =>
        tags.filter((tag): tag is string => typeof tag === "string" && tag.length <= MAX_TAG_LENGTH)
      )
      .optional()
      .catch(undefined),
  }),
});

const asked: number[] = [];

/** Whether Open Food Facts may be asked now, counting this ask: at most its limit a minute. */
function mayAsk(): boolean {
  const now = Date.now();

  while ((asked[0] ?? now) <= now - 60_000) asked.shift();
  if (asked.length >= ASKS_PER_MINUTE) return false;
  asked.push(now);

  return true;
}

/** A body's text, or null where it is longer than `max` bytes: reading stops there. */
async function readAtMost(response: Response, max: number): Promise<string | null> {
  const reader = response.body?.getReader();

  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let length = 0;

  while (true) {
    const { done, value } = await reader.read();

    if (done) return Buffer.concat(chunks, length).toString("utf8");
    length += value.length;
    if (length > max) {
      await reader.cancel();

      return null;
    }
    chunks.push(value);
  }
}

/** Ask Open Food Facts once for a code and keep what it says; null where it is unknown, busy or fails. */
async function askOpenFoodFacts(code: string): Promise<OpenFoodFactsProduct | null> {
  if (!mayAsk()) {
    log.info({ code }, "Open Food Facts asked too often this minute");

    return null;
  }
  try {
    const response = await fetch(`${PRODUCT_URL}${encodeURIComponent(code)}?fields=${FIELDS}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!response.ok) {
      await response.body?.cancel();
      log.info({ code, status: response.status }, "Open Food Facts gave no product");

      return null;
    }
    const text = await readAtMost(response, MAX_ANSWER_BYTES);

    if (text === null) return null;
    const parsed = ProductAnswerSchema.safeParse(JSON.parse(text));

    if (!parsed.success) return null;
    const { product } = parsed.data;
    const quantity = product.product_quantity ?? null;
    const unit = product.product_quantity_unit || null;
    // Open Food Facts gives a quantity in g or ml: without its unit the size is unknown.
    const kept: OpenFoodFactsProduct = {
      code,
      productName: product.product_name || null,
      quantity: unit === null ? null : quantity,
      quantityUnit: quantity === null ? null : unit,
      ingredientTags: product.ingredients_tags ?? [],
    };

    await saveOpenFoodFactsProduct(kept);

    return kept;
  } catch (error) {
    log.warn({ err: error, code }, "Looking up a barcode on Open Food Facts failed");

    return null;
  }
}

const answering = new Map<string, Promise<OpenFoodFactsProduct | null>>();

/** Open Food Facts' kept answer, else, with the lookup on, its answer now: one step shared by
 * every scan of the code while it runs, so no scan asks twice. */
function openFoodFactsAnswer(code: string): Promise<OpenFoodFactsProduct | null> {
  const pending =
    answering.get(code) ??
    (async () =>
      (await findOpenFoodFactsProduct(code)) ??
      ((await isBarcodeLookupEnabled()) ? await askOpenFoodFacts(code) : null))().finally(() =>
      answering.delete(code)
    );

  answering.set(code, pending);

  return pending;
}

const NO_SIZE: PackSize = { amount: null, unit: null };

async function packSizeOf(product: OpenFoodFactsProduct | null): Promise<PackSize> {
  if (!product || product.quantity === null) return NO_SIZE;

  return withStoredUnit({ amount: product.quantity, unit: product.quantityUnit }, await getUnits());
}

/**
 * What a code means to the household: its own Barcode, else Open Food Facts' kept answer, else,
 * where the lookup is on, Open Food Facts asked now. Null where none answers.
 */
export async function readBarcode(
  householdId: string,
  code: string
): Promise<PantryBarcodeDto | null> {
  const own = await findHouseholdBarcode(householdId, code);
  const named = async ({ ingredientId, name }: { ingredientId: string; name: string }) => {
    const localeNames = await findLocaleNames(householdId, [ingredientId]);

    return { ingredientId, name, localeNames: localeNames.get(ingredientId) ?? {} };
  };

  if (own) return { food: await named(own), amount: own.amount, unit: own.unit };
  const product = await openFoodFactsAnswer(code);

  if (!product) return null;
  const chosen = barcodeAnswerFood(
    await findTaggedSeedFoods(product.ingredientTags),
    product.productName
  );
  const food =
    chosen && "food" in chosen
      ? await named({ ingredientId: chosen.food.id, name: chosen.food.name })
      : chosen;

  return { food, ...(await packSizeOf(product)) };
}

/** What an add with a scanned code teaches: the code, and Open Food Facts' size, else the one the
 * member typed. The size is taught only where the household had no answer yet. */
export async function barcodeTeaching({
  code,
  size,
}: {
  code: string;
  size?: { amount: number; unit: string | null };
}): Promise<BarcodeTeaching> {
  const known = await packSizeOf(await findOpenFoodFactsProduct(code));

  return {
    code,
    size: known.amount === null && size ? withStoredUnit(size, await getUnits()) : known,
  };
}
