import type {ServerInfo} from "../hub/IHubServerAPI";

export interface Hmac {
    key: string
}

export interface WebhookRetry {
    attempts: number,
    delaySeconds: number,
    policy?: "linear" | "exponential" | "constant"
}

export interface Webhook {
    url: string,
    events: string[],
    hmac?: Hmac,
    retries?: WebhookRetry,
}

export interface NowebStoreConfig {
    enabled: boolean,
    fullSync: boolean,
}

export interface NowebConfig {
    markOnline: boolean,
    store?: NowebStoreConfig
}

export interface WebjsConfig {
    tagsEventsOn: boolean,
}

export interface GowsStorageConfig {
    messages?: boolean | null,
    groups?: boolean | null,
    chats?: boolean | null,
    labels?: boolean | null,
    contacts?: boolean | null,
    messageSecrets?: boolean | null,
}

export interface GowsConfig {
    storage?: GowsStorageConfig,
}

export interface ClientSessionConfig {
    deviceName?: string;
    browserName?: string;
}

export interface IgnoreConfig {
    status?: boolean,
    groups?: boolean,
    channels?: boolean,
    broadcast?: boolean,
    bots?: boolean,
}

export interface SessionConfig {
    metadata: any,
    webhooks: Webhook[];
    proxy: any;
    noweb?: NowebConfig;
    webjs?: WebjsConfig;
    gows?: GowsConfig;
    client?: ClientSessionConfig | null;
    ignore?: IgnoreConfig;
}

export type SessionStatus =
    | "STOPPED"
    | "STARTING"
    | "SCAN_QR_CODE"
    | "PASSKEY_REQUIRED"
    | "PASSKEY_CONFIRMATION_REQUIRED"
    | "WORKING"
    | "FAILED";

// The session is in the middle of the passkey (WebAuthn) pairing flow
export const PasskeySessionStatuses: SessionStatus[] = [
    "PASSKEY_REQUIRED",
    "PASSKEY_CONFIRMATION_REQUIRED",
];
export type SessionMe = {
    id: string;
    pushName: string
}

export const SessionStatuses = [
    "WORKING",
    "FAILED",
    "STARTING",
    "SCAN_QR_CODE",
    "PASSKEY_REQUIRED",
    "PASSKEY_CONFIRMATION_REQUIRED",
    "STOPPED",
];

type SessionName = string;

export interface Session {
    name: SessionName;
    status: SessionStatus;
    config: SessionConfig;
    server?: ServerInfo;
    me?: SessionMe;
}

export interface Label {
    id: string;
    name: string;
    color: number;
    colorHex: string;
    type?: number;
    isActive?: boolean;
}

export interface GroupParticipant {
    id: string;
    pn: string | null;
    role: string;
}

export interface GroupParticipantTag {
    id: string;
    tag: string | null;
    timestamp: number | null;
}

export interface SessionStartRequest {
    name?: SessionName;
    config: SessionConfig;
    start: boolean
}

export interface App {
    id: string;
    session: string;
    app: string;
    config: any;
    // If true, the app is enabled. Optional for backward compatibility
    enabled?: boolean;
}

export interface SessionActions {
    read?: boolean;
    send?: boolean;
    control?: boolean;
    setting?: boolean;
    app?: boolean;
    delete?: boolean;
}

export interface ApiKeyRequest {
    isAdmin: boolean;
    session: string | null;
    isActive: boolean;
    actions?: SessionActions | null;
}

export interface ApiKeyDTO {
    id: string;
    key: string;
    isActive: boolean;
    isAdmin: boolean;
    session?: string | null;
    actions?: SessionActions | null;
}

export enum LinkPreview {
    OFF = 'OFF',
    LQ = 'LG',
    HQ = 'HG',
}

export interface ChatWootAppConfig {
    url: string;
    accountId: number;
    accountToken: string;
    inboxId: number;
    inboxIdentifier: string;
    locale: string;
    // Link preview quality for URLs in messages (optional)
    linkPreview?: LinkPreview;
    commands?: ChatWootCommandsConfig;
    // Optional set of message templates
    templates?: Record<string, string>;
    // Optional conversations configuration
    conversations?: ChatWootConversationsConfig;
}

export interface Locale {
    name: string;
    locale: string;
}

// App-level commands configuration
export interface ChatWootCommandsConfig {
    server: boolean;
    queue?: boolean;
}

// Conversations configuration for ChatWoot app
export type ConversationSort =
    | 'activity_newest'
    | 'created_newest'
    | 'created_oldest'
    | 'activity_oldest';

export type ConversationStatus = 'open' | 'pending' | 'snoozed' | 'resolved';

export type ChatWootOutgoingMode = 'private-note' | 'message';

export type ChatWootHighDefinitionMediaMode = 'private-note' | 'message' | 'skip';

export interface ChatWootConversationsConfig {
    // required
    sort: ConversationSort;
    // optional: null means filter is off
    status?: ConversationStatus[] | null;
    // process message.ack events to mark ChatWoot conversations as read
    markAsRead?: boolean;
    // mark ChatWoot conversation as read when you reply from the phone
    markAsReadOnPhoneReply?: boolean;
    syncMessageStatus?: boolean;
    // send an agent reply that is a single emoji as a WhatsApp reaction to the replied-to message
    emojiReplyAsReaction?: boolean;
    // how to mirror messages sent from WhatsApp (not by ChatWoot): private note or public outgoing message
    outgoing?: ChatWootOutgoingMode;
    // how to show the HD copy of a photo or video: private note or message reply, or skip it
    highDefinitionMediaMode?: ChatWootHighDefinitionMediaMode;
}

export interface CallsAppChannelConfig {
    reject: boolean;
    message?: string;
    waitBeforeDecline?: number;
    waitBeforeResponse?: number;
}

export interface CallsAppConfig {
    dm: CallsAppChannelConfig;
    group: CallsAppChannelConfig;
}

export interface McpAppConfig {
    actions?: SessionActions | null;
    key_id?: string;
    key?: string;
}

export interface PhoneNumbersCacheConfig {
    // Duration strings, e.g. '24h', '31d'
    memoryTtl?: string;
    persistent?: boolean;
    persistentTtl?: string;
}

export interface PhoneNumbersBaseConfig {
    strict?: boolean;
    lookup?: boolean;
    cache?: PhoneNumbersCacheConfig;
}

export interface PhoneNumbersRuleConfig {
    // Regexp on digits only, no + or @c.us
    regexp: string;
    // Also check the replaced form, e.g. "^52(\d{10})$" => "521$1"
    replace?: string;
}

export interface PhoneNumbersAppConfig extends PhoneNumbersBaseConfig {
    // First matching rule wins, no rules - every number is resolved
    rules?: PhoneNumbersRuleConfig[];
}

export type BrazilianPhoneNumbersAppConfig = PhoneNumbersBaseConfig;
export type ArgentinePhoneNumbersAppConfig = PhoneNumbersBaseConfig;
export type MexicanPhoneNumbersAppConfig = PhoneNumbersBaseConfig;
