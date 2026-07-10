import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { config } from "../config.js";

// One shared DocumentClient. In production the SDK picks up credentials from the
// App Runner instance role. Locally, DYNAMODB_ENDPOINT points at DynamoDB Local
// and dummy creds come from env.
export const rawDdb = new DynamoDBClient({
  region: config.awsRegion,
  ...(config.dynamoEndpoint ? { endpoint: config.dynamoEndpoint } : {}),
});

export const ddb = DynamoDBDocumentClient.from(rawDdb, {
  marshallOptions: { removeUndefinedValues: true },
});

export const TABLE = config.tableName;
