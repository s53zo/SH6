type GeographyContext = Readonly<{
  slot: string;
  revision: number;
  bands: readonly string[];
  total: number;
  filters: Readonly<{
    band: string;
    radio: string;
    years: readonly number[];
    months: readonly number[];
  }>;
}>;

type GeographyFormat = Readonly<{
  escapeHtml: (value: string) => string;
  escapeAttr: (value: string) => string;
  formatNumberSh6: (value: number | string) => string;
  formatBandLabel: (band: string) => string;
  continentClass: (continent: string) => string;
  continentLabel: (continent: string) => string;
  normalizeContinent: (continent: string) => string;
  mapAllFooter: (count: number) => string;
}>;

type WorkedSummary = Readonly<{
  cw: number;
  digital: number;
  phone: number;
  qsos: number;
  bandCounts: ReadonlyMap<string, number>;
}>;
