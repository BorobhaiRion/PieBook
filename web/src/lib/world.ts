import { specialOf } from "./figure";
import type { Land } from "./figure-special";
import type { Figure } from "./types";

export const needsWorld = (figure: Pick<Figure, "chart_spec">) => specialOf(figure) === "map";

/** Country outlines (Natural Earth, public domain). Loaded only when a figure is a map. */
export const loadWorld = async () => (await import("./world.json")).default as unknown as Land[];
