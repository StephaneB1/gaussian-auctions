import { DynamoRepo } from "./dynamoRepo.js";
import type { Repo } from "./repo.js";

/** The process-wide repository. Swapped for InMemoryRepo in unit tests. */
export const repo: Repo = new DynamoRepo();
