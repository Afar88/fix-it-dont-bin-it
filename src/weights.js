// Typical weights (kg) for common household items, used for the
// "Saved from the dump" estimate. Sources: average manufacturer weights.
export const ITEM_WEIGHTS = {
  phone: 0.2,
  charger: 0.1,
  cable: 0.05,
  fan: 2.5,
  shoe: 0.8,
  laptop: 2.0,
  tv: 8.0,
  kettle: 1.2,
  toaster: 1.5,
  iron: 1.4,
  radio: 1.0,
  blender: 2.2,
  headphone: 0.25,
  lamp: 1.0,
  bicycle: 12.0,
  watch: 0.1,
  toy: 0.4,
  drill: 1.8,
  microwave: 11.0,
  other: 1.0,
};

export function weightFor(itemName = "") {
  const n = itemName.toLowerCase();
  let best = "other";
  for (const key of Object.keys(ITEM_WEIGHTS)) {
    if (key !== "other" && n.includes(key)) {
      best = key;
      break;
    }
  }
  return { key: best, kg: ITEM_WEIGHTS[best] };
}
