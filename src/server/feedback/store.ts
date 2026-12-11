/**
 * Saving feedback. One row per submission, written at once so the agent can
 * be given its id.
 */

import { toJsonParameter, type Query } from "../database.js";
import { FEEDBACK_COLUMNS, type FeedbackRecord } from "./record.js";

const columns = FEEDBACK_COLUMNS.join(", ");

/** The row travels as one JSON parameter, mapped onto the table's columns by name. */
export const INSERT_FEEDBACK =
  `INSERT INTO feedback (${columns}) SELECT ${columns} FROM jsonb_populate_record(NULL::feedback, $1::jsonb) RETURNING id`;

/** Inserts the record and returns its id. */
export async function insertFeedback(query: Query, record: FeedbackRecord): Promise<number> {
  const { rows } = await query(INSERT_FEEDBACK, [toJsonParameter(record)]);
  return Number(rows[0]?.id);
}
