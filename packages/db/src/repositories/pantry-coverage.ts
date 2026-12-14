import type { SQL, SQLWrapper } from "drizzle-orm";
import { and, eq, gte, isNotNull, isNull, or, sql } from "drizzle-orm";
import { alias, QueryBuilder } from "drizzle-orm/pg-core";

import type { LineReadings } from "@norish/shared/lib/line-foods";
import { db } from "@norish/db/drizzle";
import { PANTRY_EXPIRY_WEEK_DAYS } from "@norish/shared/lib/pantry";

import {
  ingredientAliases,
  ingredients,
  pantryIngredients,
  recipeIngredients,
  recipes,
} from "../schema";
import { arrayParam } from "./array-params";
import { KIND_DEPTH_MAX } from "./ingredient-kinds";
import { withLineFoods } from "./line-foods";

const coveredParent = alias(ingredients, "covered_parent");
const qb = new QueryBuilder();
const MISSING_LINE = -1;

// Drizzle has no recursive CTE builder. Carry each entry's score up to its ancestors.
export function coveredCte(householdId: string, mode: "kept" | { today: string }) {
  const { stock, points } =
    mode === "kept"
      ? { stock: undefined, points: sql`0` }
      : {
          stock: and(
            eq(pantryIngredients.runOut, false),
            or(isNull(pantryIngredients.expiryDate), gte(pantryIngredients.expiryDate, mode.today))
          ),
          points: sql`greatest(0, ${PANTRY_EXPIRY_WEEK_DAYS} - (${pantryIngredients.expiryDate} - ${mode.today}::date))`,
        };
  const entries = qb
    .select({ id: pantryIngredients.ingredientId, depth: sql`0`, points })
    .from(pantryIngredients)
    .where(and(eq(pantryIngredients.householdId, householdId), stock));
  const parents = qb
    .select({
      id: coveredParent.parentId,
      depth: sql`covered.depth + 1`,
      points: sql`covered.points`,
    })
    .from(sql`covered`)
    .innerJoin(coveredParent, eq(coveredParent.id, sql`covered.ingredient_id`))
    .where(and(isNotNull(coveredParent.parentId), sql`covered.depth < ${KIND_DEPTH_MAX}`));

  const fields = {
    coveredId: sql<string>`covered.ingredient_id`.as("covered_id"),
    points: sql<number>`covered.points`.as("covered_points"),
  };
  const walk = qb.select(fields).from(sql`covered`);

  return qb
    .$with("covered_foods", fields)
    .as(
      sql`with recursive covered(ingredient_id, depth, points) as (${entries} union ${parents}) ${walk}`
    );
}

// A missing line scores -1, a held line 0 to 7. Only the earliest usable expiry counts.
function linePoints(food: SQLWrapper, alternatives: SQLWrapper, covered: SQL): SQL<number> {
  const points = sql`(${covered} ->> ${food}::text)::int`;

  return sql<number>`case when bool_or(${alternatives}) or bool_and(${points} is not null)
    then coalesce(max(${points}), ${MISSING_LINE}) else ${MISSING_LINE} end`;
}

// The line's food that scored it, for the card to say why a recipe ranks up.
function lineFood(food: SQLWrapper, covered: SQL): SQL<string> {
  return sql<string>`(array_agg(${food} order by (${covered} ->> ${food}::text)::int desc nulls last, ${food}))[1]`;
}

// Score the reader's own readings once, by line id (ADR-0042).
function readPoints(readings: LineReadings, covered: SQL): SQL {
  const rows = Object.entries(readings).flatMap(([lineId, { foods, joined }]) =>
    (foods.length > 0 ? foods.map((food) => food.ingredientId) : [null]).map((ingredientId) => ({
      lineId,
      ingredientId,
      alternatives: joined === "alternatives",
    }))
  );
  const column = <T>(name: string) => sql<T>`${sql.identifier(name)}`.as(name);
  const lineIds = arrayParam(
    rows.map((row) => row.lineId),
    "uuid"
  );
  const foodIds = arrayParam(
    rows.map((row) => row.ingredientId),
    "uuid"
  );
  const alternatives = arrayParam(
    rows.map((row) => row.alternatives),
    "boolean"
  );
  // A subquery's field is read by its bare name, so these are named apart from the lines' columns.
  const read = qb
    .select({
      lineId: column<string>("read_line_id"),
      ingredientId: column<string | null>("read_ingredient_id"),
      alternatives: column<boolean>("read_alternatives"),
    })
    .from(
      sql`unnest(${lineIds}, ${foodIds}, ${alternatives}) as read(read_line_id, read_ingredient_id, read_alternatives)`
    )
    .as("read_food");
  const lines = qb
    .select({
      lineId: read.lineId,
      points: linePoints(read.ingredientId, read.alternatives, covered).as("read_points"),
      food: lineFood(read.ingredientId, covered).as("read_food_id"),
    })
    .from(read)
    .groupBy(read.lineId)
    .as("read_lines");

  return sql`(${qb
    .select({
      lines: sql`coalesce(jsonb_object_agg(${lines.lineId}, jsonb_build_object('points', ${lines.points}, 'food', ${lines.food})), '{}'::jsonb)`,
    })
    .from(lines)})`;
}

/** One best score per food, then one per line, including lines read through the reader's catalogue. */
export function pantryCoverageSql(householdId: string, today: string, readings: LineReadings = {}) {
  const entries = coveredCte(householdId, { today });
  const foods = qb
    .select({
      id: entries.coveredId,
      points: sql`max(${entries.points})`.as("food_points"),
    })
    .from(entries)
    .groupBy(entries.coveredId)
    .as("stock");
  const scores = qb.$with("food_scores").as(
    qb
      .with(entries)
      .select({ scores: sql`jsonb_object_agg(${foods.id}, ${foods.points})`.as("scores") })
      .from(foods)
  );
  const covered = sql`(${qb.select({ scores: scores.scores }).from(scores)})`;
  const stored = linePoints(
    ingredientAliases.ingredientId,
    sql`${recipeIngredients.joined} = 'alternatives'`,
    covered
  );
  const read = sql`(${readPoints(readings, covered)} -> ${recipeIngredients.id}::text)`;
  const points = sql<number>`coalesce((${read} ->> 'points')::int, ${stored})`;
  const food = sql<string>`case when ${read} is null then ${lineFood(ingredientAliases.ingredientId, covered)}
    else (${read} ->> 'food')::uuid end`;
  const lines = withLineFoods(
    db
      .select({ points: points.as("line_points"), food: food.as("line_food") })
      .from(recipeIngredients)
      .$dynamic()
  )
    .where(eq(recipeIngredients.recipeId, recipes.id))
    .groupBy(recipeIngredients.id)
    .as("recipe_lines");

  const coverage = qb
    .select({
      share: sql<number | null>`avg((${lines.points} >= 0)::int)::real`.as("covered_share"),
      score: sql<number>`sum(greatest(0, ${lines.points}))`.as("expiry_score"),
      expiringFoodId: sql<
        string | null
      >`(array_agg(${lines.food} order by ${lines.points} desc, ${lines.food}) filter (where ${lines.points} > 0))[1]`.as(
        "expiring_food"
      ),
    })
    .from(lines)
    .as("coverage");

  return { scores, coverage };
}
