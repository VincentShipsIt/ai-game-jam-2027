import { constants, setPriority } from "node:os";

// The Windows check machine draws the game in software and starts everything else at low priority.
// The town server then got no processor time for up to 49 seconds. Real servers do not draw.
if (process.env.CI && process.platform === "win32") setPriority(constants.priority.PRIORITY_HIGH);
