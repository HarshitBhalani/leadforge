/**
 * Niche definitions. Each niche maps to:
 *  - osm: OpenStreetMap tag filters (key=value), queried through Overpass
 *  - overture: ILIKE patterns matched against Overture's basic_category + taxonomy text
 */
export type Niche = {
  key: string;
  label: string;
  osm: [string, string][];
  overture: string[];
  /** Customers expect to book online (missing booking = website issue). */
  booking?: boolean;
};

export const NICHES: Niche[] = [
  { key: "dentist", label: "Dentist", osm: [["amenity", "dentist"], ["healthcare", "dentist"]], overture: ["%dentist%", "%dental%", "%orthodont%"], booking: true },
  { key: "plumber", label: "Plumber", osm: [["craft", "plumber"]], overture: ["%plumb%"] },
  { key: "roofer", label: "Roofer", osm: [["craft", "roofer"]], overture: ["%roofing%", "%roofer%"] },
  { key: "hvac", label: "HVAC", osm: [["craft", "hvac"]], overture: ["%hvac%", "%heating%", "%air_condition%"] },
  { key: "electrician", label: "Electrician", osm: [["craft", "electrician"]], overture: ["%electrician%"] },
  { key: "hair_salon", label: "Hair salon / Barber", osm: [["shop", "hairdresser"]], overture: ["%hair_salon%", "%barber%", "%hairdress%"], booking: true },
  { key: "beauty_salon", label: "Beauty salon / Nails / Spa", osm: [["shop", "beauty"]], overture: ["%beauty_salon%", "%nail_salon%", "%day_spa%", "%skin_care%"], booking: true },
  { key: "restaurant", label: "Restaurant", osm: [["amenity", "restaurant"]], overture: ["%restaurant%"], booking: true },
  { key: "cafe", label: "Cafe / Bakery", osm: [["amenity", "cafe"], ["shop", "bakery"]], overture: ["%cafe%", "%coffee%", "%bakery%"] },
  { key: "lawyer", label: "Lawyer / Law firm", osm: [["office", "lawyer"]], overture: ["%lawyer%", "%attorney%", "%law_firm%", "%legal_service%"] },
  { key: "real_estate", label: "Real estate agent", osm: [["office", "estate_agent"]], overture: ["%real_estate%"] },
  { key: "auto_repair", label: "Auto repair", osm: [["shop", "car_repair"]], overture: ["%auto_repair%", "%car_repair%", "%auto_body%", "%mechanic%"] },
  { key: "landscaping", label: "Landscaping / Gardener", osm: [["craft", "gardener"]], overture: ["%landscap%", "%gardener%", "%lawn%"] },
  { key: "gym", label: "Gym / Fitness", osm: [["leisure", "fitness_centre"]], overture: ["%gym%", "%fitness%"], booking: true },
  { key: "chiropractor", label: "Chiropractor / Physio", osm: [["healthcare", "chiropractor"], ["healthcare", "physiotherapist"]], overture: ["%chiropract%", "%physical_therap%", "%physiotherap%"], booking: true },
  { key: "cleaning", label: "Cleaning service", osm: [["craft", "cleaning"], ["office", "cleaning"]], overture: ["%cleaning%", "%janitorial%", "%maid%"] },
  { key: "painter", label: "Painter / Decorator", osm: [["craft", "painter"]], overture: ["%painting%", "%painter%"] },
  { key: "carpenter", label: "Carpenter / Contractor", osm: [["craft", "carpenter"]], overture: ["%carpent%", "%contractor%", "%remodel%"] },
];

export const CUSTOM_NICHE = "custom";

export function getNiche(key: string): Niche | undefined {
  return NICHES.find((n) => n.key === key);
}

/** Keyword allowed for a custom niche: letters, numbers, spaces, hyphen. Keeps queries safe and simple. */
export const CUSTOM_KEYWORD_RE = /^[\p{L}\p{N} \-]{2,40}$/u;
