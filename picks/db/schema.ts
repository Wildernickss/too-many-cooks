import { sqliteTable, text, primaryKey } from "drizzle-orm/sqlite-core";

export const decisions = sqliteTable("decisions",{
  owner: text("owner").notNull(),
  id: text("id").notNull(),
  kind: text("kind").notNull(),
  data: text("data").notNull(),
  stamp: text("stamp").notNull()
},t=>[primaryKey({columns:[t.owner,t.id]})])
