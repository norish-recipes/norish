import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json" with { type: "json" };
import { ServerConfigKeys, UnitsConfigSchema } from "@norish/config/zod/server-config";
import { getConfig } from "@norish/db/repositories/server-config";

/** The instance's units map, the shipped one until a valid map is stored. */
export async function getUnits(): Promise<UnitsMap> {
  const wrapped = UnitsConfigSchema.safeParse(await getConfig<unknown>(ServerConfigKeys.UNITS));

  return wrapped.success ? wrapped.data.units : (defaultUnits as UnitsMap);
}
