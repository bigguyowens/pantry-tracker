export const UNITS = ["count", "cup", "tbsp", "tsp", "oz", "lb", "g", "kg", "ml", "l"] as const;
export const LOCATIONS = ["pantry", "fridge", "freezer", "garage", "other"] as const;

export type Unit = (typeof UNITS)[number];
export type Location = (typeof LOCATIONS)[number];
