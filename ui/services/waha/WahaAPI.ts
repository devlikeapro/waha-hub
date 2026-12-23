import {ServerId} from "../hub/IHubServerAPI";
import {ApiKeyDTO, ApiKeyRequest, App, Label, Locale, Session, SessionConfig, SessionStartRequest, GroupParticipant, GroupParticipantTag} from './dtos';
import {IWahaAPIClient} from "./IWahaAPIClient";
import {HTTPRequest} from "./HTTPRequest";

export interface MediaFile {
    data: string;
    mimetype: string;
    filename?: string;
}

/**
 * Go over metadata fields convert it to big key=value;key=value string
 * @param metadata
 */
function makeFilterCompatible(metadata: any): string {
    if (!metadata) {
        return metadata
    }
    const result = []
    for (const key in metadata) {
        if (metadata.hasOwnProperty(key)) {
            result.push(`${key}=${metadata[key]}`)
        }
    }
    return result.join(';')
}

// Session proxy endpoints when the session exists, the admin-only /api/proxy ones for a not yet created session
function proxyUri(sessionName: string | null, path: string): string {
    if (sessionName) {
        return `/api/sessions/${sessionName}/${path}`
    }
    return `/api/${path}`
}

export class WahaAPI {
    private api: IWahaAPIClient;

    constructor(api: IWahaAPIClient) {
        this.api = api;
    }

    call(serverId: ServerId, request: HTTPRequest): Promise<any> {
        return this.api.call(serverId, request);
    }

    async getSessions(serverId: ServerId): Promise<Session[]> {
        const sessions = await this.api.call(serverId, {
            method: 'GET',
            uri: '/api/sessions',
            params: {all: true},
        });
        return sessions.map(this.processSession);
    }

    processSession(session: Session) {
        if (!session.config) {
            session.config = {
                webhooks: [],
                proxy: {},
                metadata: {},
                ignore: null,
            }
        }
        if (!session.config.webhooks) {
            session.config.webhooks = []
        }
        session.config.webhooks = [].concat(session.config.webhooks)
        if (!session.config.metadata) {
            session.config.metadata = {}
        }

        // @ts-ignore
        session._metadata = makeFilterCompatible(session.config.metadata)

        if (!session.config.noweb) {
            session.config.noweb = {
                markOnline: true,
                store: {enabled: false, fullSync: false}
            }
        }
        if (!session.config.webjs) {
            session.config.webjs = {
                tagsEventsOn: false,
            }
        }
        if (!session.config.gows) {
            session.config.gows = {
                storage: {
                    messages: true,
                    groups: true,
                    chats: true,
                    labels: true,
                    contacts: true,
                    messageSecrets: true,
                },
            }
        }
        if (session.config.gows.storage) {
            // Sessions saved before the flags existed should show them as enabled
            session.config.gows.storage.contacts = session.config.gows.storage.contacts ?? true
            session.config.gows.storage.messageSecrets = session.config.gows.storage.messageSecrets ?? true
        }
        for (const webhook of session.config.webhooks) {
            if (!webhook.retries) {
                webhook.retries = {attempts: 15, delaySeconds: 2, policy: "constant"}
            }
            if (!webhook.retries.policy) {
                webhook.retries.policy = "constant"
            }
            if (webhook.retries.attempts === null || webhook.retries.attempts === undefined) {
                webhook.retries.attempts = 15
            }
            if (webhook.retries.delaySeconds === null || webhook.retries.delaySeconds === undefined) {
                webhook.retries.delaySeconds = 2
            }
            if (!webhook.hmac || !webhook.hmac.key) {
                webhook.hmac = {key: null}
            }
        }
        if (!session.config.proxy) {
            session.config.proxy = {}
        }
        return session
    }

    getSession(serverId: ServerId, sessionName: string): Promise<Session> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/sessions/${sessionName}`,
            params: {},
        });
    }

    getProxyInfo(serverId: ServerId, sessionName: string | null, body: any): Promise<any> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: proxyUri(sessionName, 'proxy/info'),
            params: {},
            body: body,
        });
    }

    probeProxyConnect(serverId: ServerId, sessionName: string | null, body: any): Promise<any> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: proxyUri(sessionName, 'proxy/probe/connect'),
            params: {},
            body: body,
        });
    }

    probeProxyExitIp(serverId: ServerId, sessionName: string | null, body: any): Promise<any> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: proxyUri(sessionName, 'proxy/probe/exit-ip'),
            params: {},
            body: body,
        });
    }

    probeProxyHttp(serverId: ServerId, sessionName: string | null, body: any): Promise<any> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: proxyUri(sessionName, 'proxy/probe/http'),
            params: {},
            body: body,
        });
    }

    probeProxyWebSocket(serverId: ServerId, sessionName: string | null, body: any): Promise<any> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: proxyUri(sessionName, 'proxy/probe/websocket'),
            params: {},
            body: body,
        });
    }

    createSession(serverId: ServerId, body: SessionStartRequest): Promise<void> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: `/api/sessions/`,
            params: {},
            body: body,
        });
    }

    updateSession(serverId: ServerId, sessionName: string, config: SessionConfig): Promise<void> {
        return this.api.call(serverId, {
            method: 'PUT',
            uri: `/api/sessions/${sessionName}`,
            params: {},
            body: {config: config},
        });
    }

    deleteSession(serverId: ServerId, sessionName: string): Promise<void> {
        return this.api.call(serverId, {
            method: 'DELETE',
            uri: `/api/sessions/${sessionName}`,
            params: {},
        });
    }

    startSession(serverId: ServerId, sessionName: string): Promise<void> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: `/api/sessions/${sessionName}/start`,
            params: {},
        });
    }

    stopSession(serverId: ServerId, sessionName: string): Promise<void> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: `/api/sessions/${sessionName}/stop`,
            params: {},
        });
    }

    restartSession(serverId: ServerId, sessionName: string): Promise<void> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: `/api/sessions/${sessionName}/restart`,
            params: {},
        });
    }

    logoutSession(serverId: ServerId, sessionName: string): Promise<void> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: `/api/sessions/${sessionName}/logout`,
            params: {},
        });
    }

    getScreenshot(serverId: ServerId, sessionName: string): Promise<string> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/screenshot`,
            params: {session: sessionName},
        });
    }

    getQR(serverId: ServerId, sessionName: string): Promise<string> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/${sessionName}/auth/qr`,
            params: {},
        });
    }

    getChatsOverview(serverId: ServerId, sessionName: string, limit, offset?: number, merge?: boolean, addressing?: string): Promise<any> {
        const params: Record<string, any> = {limit: limit}
        if (offset !== undefined) {
            params.offset = offset
        }
        if (merge !== undefined) {
            params.merge = merge
        }
        if (addressing !== undefined) {
            params.addressing = addressing
        }
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/${sessionName}/chats/overview`,
            params: params,
        });
    }

    getChatsMessages(serverId: ServerId, sessionName: string, chatId: string, limit: number, offset: number, media: boolean, merge?: boolean): Promise<any> {
        const params: Record<string, any> = {
            limit: limit,
            offset: offset,
            downloadMedia: media,
            sortBy: "messageTimestamp",
            sortOrder: "desc",
        }
        if (merge !== undefined) {
            params.merge = merge
        }
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/${sessionName}/chats/${chatId}/messages`,
            params,
        });
    }

    getLabels(serverId: ServerId, sessionName: string): Promise<Label[]> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/${sessionName}/labels`,
            params: {},
        });
    }

    getChatLabels(serverId: ServerId, sessionName: string, chatId: string): Promise<Label[]> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/${sessionName}/labels/chats/${chatId}`,
            params: {},
        });
    }

    setChatLabels(serverId: ServerId, sessionName: string, chatId: string, labelIds: string[]): Promise<void> {
        return this.api.call(serverId, {
            method: 'PUT',
            uri: `/api/${sessionName}/labels/chats/${chatId}`,
            params: {},
            body: {labels: labelIds.map((id) => ({id}))},
        });
    }

    getGroupParticipants(serverId: ServerId, sessionName: string, groupId: string): Promise<GroupParticipant[]> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/${sessionName}/groups/${groupId}/participants/v2`,
            params: {},
        });
    }

    getGroupParticipantTags(serverId: ServerId, sessionName: string, groupId: string): Promise<GroupParticipantTag[]> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/${sessionName}/groups/${groupId}/participants/v2/tags`,
            params: {},
        });
    }

    getGroupParticipantTag(serverId: ServerId, sessionName: string, groupId: string, participantId: string): Promise<GroupParticipantTag> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/${sessionName}/groups/${groupId}/participants/v2/tags/${participantId}`,
            params: {},
        });
    }

    getMyGroupParticipantTag(serverId: ServerId, sessionName: string, groupId: string): Promise<GroupParticipantTag> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/${sessionName}/groups/${groupId}/participants/v2/tags/my`,
            params: {},
        });
    }

    setMyGroupParticipantTag(serverId: ServerId, sessionName: string, groupId: string, tag: string): Promise<boolean> {
        return this.api.call(serverId, {
            method: 'PUT',
            uri: `/api/${sessionName}/groups/${groupId}/participants/v2/tags/my`,
            params: {},
            body: {tag: tag},
        });
    }

    findPNByLid(serverId: ServerId, sessionName: string, lid: string): Promise<{ lid: string, pn: string | null }> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/${sessionName}/lids/${lid}`,
            params: {},
        });
    }

    findLIDByPhoneNumber(serverId: ServerId, sessionName: string, phoneNumber: string): Promise<{ lid: string | null, pn: string }> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/${sessionName}/lids/pn/${phoneNumber}`,
            params: {},
        });
    }

    getChatMessage(serverId: ServerId, sessionName: string, messageId: string, chatId: string = 'all'): Promise<any> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/${sessionName}/chats/${chatId}/messages/${messageId}`,
            params: { downloadMedia: true },
        });
    }

    readChatMessages(serverId: ServerId, sessionName: string, chatId: string, body?: { messages?: number, days?: number }): Promise<any> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: `/api/${sessionName}/chats/${chatId}/messages/read`,
            params: {},
            body: body || {},
        });
    }

    sendText(serverId: ServerId, sessionName: string, chatId: string, text: string): Promise<any> {
        const body = {
            session: sessionName,
            chatId: chatId,
            text: text,
        }
        return this.api.call(serverId, {
            method: 'POST',
            uri: '/api/sendText',
            params: {},
            body: body,
        })
    }

    sendImage(serverId: ServerId, sessionName: string, chatId: string, file: MediaFile, caption?: string): Promise<any> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: '/api/sendImage',
            params: {},
            body: { session: sessionName, chatId: chatId, file: file, caption: caption },
        })
    }

    sendVideo(serverId: ServerId, sessionName: string, chatId: string, file: MediaFile, caption?: string): Promise<any> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: '/api/sendVideo',
            params: {},
            body: { session: sessionName, chatId: chatId, file: file, caption: caption, convert: true },
        })
    }

    sendVoice(serverId: ServerId, sessionName: string, chatId: string, file: MediaFile): Promise<any> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: '/api/sendVoice',
            params: {},
            body: { session: sessionName, chatId: chatId, file: file, convert: true },
        })
    }

    sendFile(serverId: ServerId, sessionName: string, chatId: string, file: MediaFile, caption?: string): Promise<any> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: '/api/sendFile',
            params: {},
            body: { session: sessionName, chatId: chatId, file: file, caption: caption },
        })
    }

    getPairingCode(serverId: ServerId, sessionName: string, phone: string): Promise<string> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: `/api/${sessionName}/auth/request-code`,
            params: {},
            body: {phoneNumber: phone},
        });
    }

    getPasskeyChallenge(serverId: ServerId, sessionName: string): Promise<any> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/${sessionName}/auth/passkey/challenge`,
            params: {},
        });
    }

    submitPasskey(serverId: ServerId, sessionName: string, assertion: any): Promise<void> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: `/api/${sessionName}/auth/passkey`,
            params: {},
            body: assertion,
        });
    }

    getPasskeyConfirmation(serverId: ServerId, sessionName: string): Promise<any> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/${sessionName}/auth/passkey/confirmation`,
            params: {},
        });
    }

    confirmPasskey(serverId: ServerId, sessionName: string): Promise<void> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: `/api/${sessionName}/auth/passkey/confirm`,
            params: {},
            body: {},
        });
    }

    getContact(serverId: ServerId, sessionName: string, contactId: string): Promise<any> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/contacts`,
            params: {session: sessionName, contactId},
        });
    }

    getProfilePicture(serverId: ServerId, sessionName: string, contactId: string): Promise<string> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/contacts/profile-picture?`,
            params: {session: sessionName, contactId},
        });
    }

    getServerVersion(serverId: ServerId): Promise<any> {
        return this.api.call(serverId, {
            method: 'GET',
            // use old API till 2025.6
            uri: `/api/version`,
            // uri: `/api/server/version`,
            params: {},
        });
    }

    getServerStatus(serverId: ServerId): Promise<any> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/server/status`,
            params: {},
        });
    }

    stopServer(serverId: ServerId, force: boolean): Promise<any> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: `/api/server/stop`,
            params: {},
            body: {
                force: force,
            }
        });
    }

    getServerEnvironment(serverId: ServerId, all: boolean): Promise<any> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/server/environment`,
            params: {all: all},
        });
    }

    //
    // Apps API
    //

    /**
     * Create a new app
     */
    createApp(serverId: ServerId, app: App): Promise<App> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: `/api/apps`,
            params: {},
            body: app,
        });
    }

    /**
     * Update an existing app
     */
    updateApp(serverId: ServerId, app: App): Promise<void> {
        return this.api.call(serverId, {
            method: 'PUT',
            uri: `/api/apps/${app.id}`,
            params: {},
            body: app,
        });
    }

    /**
     * Delete an app
     */
    deleteApp(serverId: ServerId, appId: string): Promise<any> {
        return this.api.call(serverId, {
            method: 'DELETE',
            uri: `/api/apps/${appId}`,
            params: {},
        });
    }

    /**
     * Purge an app's stored data
     */
    purgeApp(serverId: ServerId, appId: string): Promise<App> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: `/api/apps/${appId}/purge`,
            params: {},
        });
    }

    /**
     * Get all apps for a session
     */
    getApps(serverId: ServerId, sessionName: string): Promise<App[]> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/apps`,
            params: {session: sessionName},
        });
    }

    /**
     * Get list of locales for ChatWoot app
     */
    getAppChatWootLocales(serverId: ServerId): Promise<Locale[]> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/apps/chatwoot/locales`,
            params: {},
        });
    }

    //
    // API Keys
    //

    getApiKeys(serverId: ServerId): Promise<ApiKeyDTO[]> {
        return this.api.call(serverId, {
            method: 'GET',
            uri: `/api/keys`,
            params: {},
        });
    }

    createApiKey(serverId: ServerId, body: ApiKeyRequest): Promise<ApiKeyDTO> {
        return this.api.call(serverId, {
            method: 'POST',
            uri: `/api/keys`,
            params: {},
            body: body,
        });
    }

    updateApiKey(serverId: ServerId, id: string, body: ApiKeyRequest): Promise<ApiKeyDTO> {
        return this.api.call(serverId, {
            method: 'PUT',
            uri: `/api/keys/${id}`,
            params: {},
            body: body,
        });
    }

    deleteApiKey(serverId: ServerId, id: string): Promise<void> {
        return this.api.call(serverId, {
            method: 'DELETE',
            uri: `/api/keys/${id}`,
            params: {},
        });
    }
}
