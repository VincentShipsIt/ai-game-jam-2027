import { constants, getPriority, setPriority } from "node:os";

if (process.env.FIRST === "1") setPriority(constants.priority.PRIORITY_HIGH);
console.log("DIAG server priority", getPriority());
