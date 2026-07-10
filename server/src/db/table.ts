import {
  CreateTableCommand,
  DescribeTableCommand,
  ResourceNotFoundException,
} from "@aws-sdk/client-dynamodb";
import { rawDdb, TABLE } from "./client.js";
import { log } from "../log.js";

/**
 * Create the single table + GSI1 if it doesn't exist. Used by the seed script
 * and safe to call against DynamoDB Local. In production the table is created
 * once via the AWS CLI (see infra/setup.md), so this becomes a no-op.
 */
export async function ensureTable(): Promise<void> {
  // Retry the first describe — DynamoDB Local may still be starting in compose.
  for (let attempt = 0; ; attempt++) {
    try {
      await rawDdb.send(new DescribeTableCommand({ TableName: TABLE }));
      return;
    } catch (err) {
      if (err instanceof ResourceNotFoundException) break; // table missing -> create it
      if (attempt >= 20) throw err; // give up after ~10s of connection failures
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  log.info(`Creating table ${TABLE} + GSI1`);
  await rawDdb.send(
    new CreateTableCommand({
      TableName: TABLE,
      BillingMode: "PAY_PER_REQUEST",
      AttributeDefinitions: [
        { AttributeName: "PK", AttributeType: "S" },
        { AttributeName: "SK", AttributeType: "S" },
        { AttributeName: "gsi1pk", AttributeType: "S" },
        { AttributeName: "gsi1sk", AttributeType: "S" },
      ],
      KeySchema: [
        { AttributeName: "PK", KeyType: "HASH" },
        { AttributeName: "SK", KeyType: "RANGE" },
      ],
      GlobalSecondaryIndexes: [
        {
          IndexName: "gsi1",
          KeySchema: [
            { AttributeName: "gsi1pk", KeyType: "HASH" },
            { AttributeName: "gsi1sk", KeyType: "RANGE" },
          ],
          Projection: { ProjectionType: "ALL" },
        },
      ],
    }),
  );

  // Wait until ACTIVE (DynamoDB Local is near-instant; real DynamoDB a few s).
  for (let i = 0; i < 30; i++) {
    try {
      const res = await rawDdb.send(new DescribeTableCommand({ TableName: TABLE }));
      if (res.Table?.TableStatus === "ACTIVE") return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}
