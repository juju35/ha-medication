// The cards' source the tests evaluate: src/medication-card/ assembled into one classic script as
// scripts/build-frontend.mjs does (scripts/bundle.mjs).
import { bundle } from "../scripts/bundle.mjs";

export const source = bundle("src/medication-card/index.js");
