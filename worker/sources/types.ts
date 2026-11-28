/** A business as returned by one data source, before merging. */
export type RawPlace = {
  source: "osm" | "overture";
  sourceId: string;
  name: string;
  /** Name in the local script (e.g. Arabic) when `name` is the English one. */
  nameLocal: string | null;
  category: string | null;
  lat: number | null;
  lng: number | null;
  address: string | null;
  city: string | null;
  region: string | null;
  postcode: string | null;
  countryCode: string | null;
  phones: string[];
  emails: string[];
  websites: string[];
  socials: string[];
  confidence: number | null;
  operatingStatus: string | null;
};
