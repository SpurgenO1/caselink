import { prisma, type Tx } from "@/lib/db";
import { defaultSettings, settingSchemas, type SettingKey, type SettingValue } from "@/lib/schemas";

/** Reads one setting; falls back to the demo default if the row is missing or malformed. */
export async function getSetting<K extends SettingKey>(key: K, db: Tx = prisma): Promise<SettingValue<K>> {
  const row = await db.setting.findUnique({ where: { key } });
  if (!row) return defaultSettings[key];
  const parsed = settingSchemas[key].safeParse(row.value);
  return (parsed.success ? parsed.data : defaultSettings[key]) as SettingValue<K>;
}

export async function setSetting<K extends SettingKey>(key: K, value: SettingValue<K>, db: Tx = prisma) {
  const data = settingSchemas[key].parse(value) as object;
  await db.setting.upsert({ where: { key }, create: { key, value: data }, update: { value: data } });
}
