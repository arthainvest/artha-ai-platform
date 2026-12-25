export interface ParsedDocumentSection {
  pageNumber: number | null;
  heading: string | null;
  text: string;
}

export interface ParsedDocument {
  text: string;
  sections: ParsedDocumentSection[];
  pageCount: number | null;
  warnings: string[];
}

export interface ParserLimits {
  maxExtractedChars: number;
  maxPdfPages: number;
}

export interface DocumentParser {
  readonly mimeTypes: readonly string[];
  parse(content: Buffer, limits: ParserLimits): Promise<ParsedDocument>;
}

