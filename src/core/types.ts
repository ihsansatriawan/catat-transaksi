import type { TransactionCandidate } from "./validation.js";

export type AccountKind = "bank" | "cash";
export type DestinationKind = "bank" | "ewallet";

export type Account = {
  id: string;
  name: string;
  kind: AccountKind;
  aliases: string[];
};

export type Destination = {
  id: string;
  name: string;
  kind: DestinationKind;
  aliases: string[];
};

/** The kinds of value a Transaction field can hold. */
export type FieldKind = "account" | "destination" | "amount" | "fee";

export type NoteRequirement = "optional" | "required" | "none";

export type TransactionType = {
  id: string;
  keyword: string;
  aliases: string[];
  /** Fields read from the message, in order. Any leftover tokens become the Note. */
  fields: FieldKind[];
  note: NoteRequirement;
  /** The kind of external Destination this Type accepts, if it has one. */
  destinationKind?: DestinationKind;
  /** A standard message for this Type, used to generate the `/help` text. */
  example: string;
};

export type Admin = {
  id: string;
  name: string;
  telegramUserId: string;
};

export type SheetConfig = {
  name: string;
  columns: string[];
};

export type Config = {
  transactionTypes: TransactionType[];
  accounts: Account[];
  destinations: Destination[];
  sheet: SheetConfig;
  admins: Admin[];
};

export type Parser = "RULE_BASED" | "LLM";

/** The allowed vocabulary handed to the Extractor, derived from configuration. */
export type ExtractionVocabulary = {
  types: { id: string; keyword: string; aliases: string[] }[];
  accounts: { id: string; name: string; kind: AccountKind; aliases: string[] }[];
  destinations: { id: string; name: string; kind: DestinationKind; aliases: string[] }[];
};

/** What the Extractor is told: the raw message, the rule-based errors, and the allowed vocabulary. */
export type ExtractionRequest = {
  rawMessage: string;
  errors: string[];
  vocabulary: ExtractionVocabulary;
};

/**
 * What the Extractor can report. A candidate still goes through the shared
 * validator; `missing` and `multiple` are the Extractor's own findings.
 */
export type ExtractionResult =
  | { kind: "transaction"; candidate: TransactionCandidate }
  | { kind: "missing"; fields: string[] }
  | { kind: "multiple" }
  | { kind: "error"; message: string }
  | { kind: "timeout" };

/** The LLM fallback port. Implemented by the OpenRouter adapter. */
export interface Extractor {
  extract(request: ExtractionRequest): Promise<ExtractionResult>;
}

export type TransactionRow = {
  id: string;
  /** `yyyy-MM-dd HH:mm:ss` in Asia/Jakarta, the time the message was sent. */
  timestamp: string;
  adminId: string;
  type: string;
  account: string;
  destination?: string;
  amount: number;
  fee?: number;
  note?: string;
  rawMessage: string;
  parser: Parser;
};

export type IncomingMessage = {
  channel: string;
  chatId: string;
  chatType: "private" | "group";
  messageId: string;
  senderId: string;
  kind: "text" | "edited" | "unsupported";
  text: string;
  sentAt: Date;
};

export type ButtonActionName = "save" | "cancel" | "retry";

export type ButtonAction = {
  channel: string;
  chatId: string;
  senderId: string;
  action: ButtonActionName;
  transactionId: string;
};

export type PreviewAction = {
  id: ButtonActionName;
  label: string;
};

export type PreviewMessage = {
  transactionId: string;
  text: string;
  actions: PreviewAction[];
};

export type OutcomeMessage = {
  transactionId: string;
  text: string;
  actions?: PreviewAction[];
};

/** The core's outgoing requests, implemented by each Channel adapter. */
export interface Channel {
  sendText(chatId: string, text: string): Promise<void>;
  showPreview(chatId: string, preview: PreviewMessage): Promise<void>;
  showOutcome(chatId: string, outcome: OutcomeMessage): Promise<void>;
}

export interface TransactionStore {
  exists(transactionId: string): Promise<boolean>;
  append(row: TransactionRow): Promise<void>;
  /** Reads the header row (row 1) of the sheet. */
  readHeader(): Promise<string[]>;
}

export interface Clock {
  now(): Date;
}
