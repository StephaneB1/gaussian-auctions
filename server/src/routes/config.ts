import { Router } from "express";
import type { PublicConfigResponse } from "@nga/shared";
import { config } from "../config.js";

export const configRouter = Router();

// GET /api/config — non-secret settings the client needs at boot.
configRouter.get("/", (_req, res) => {
  const body: PublicConfigResponse = {
    brandName: config.brandName,
    shareTag: config.shareTag,
    currencySymbol: config.currencySymbol,
    slateUrl: config.slateUrl,
    googleClientId: config.googleClientId,
    disableGuestBid: config.disableGuestBid,
  };
  res.json(body);
});
