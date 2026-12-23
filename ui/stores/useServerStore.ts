import {defineStore} from 'pinia'
import {watchEffect} from '@vue/runtime-core';
import {reactive, ref} from "vue"
import type {IHubServerAPI, ServerId, ServerInfo} from "../services/hub/IHubServerAPI";
import type {ApiKeyRequest, GroupParticipant, GroupParticipantTag, Label, Session, SessionConfig, SessionStartRequest} from "../services/waha/dtos";
import {computed} from "../.nuxt/imports";
// @ts-ignore
import lodash from "lodash";
import {MediaFile, WahaAPI} from "../services/waha/WahaAPI";
import {WahaGlobalVersionAPI} from "../services/WahaGlobalVersionAPI";
import {HubServerLocalAPI} from "../services/impl/hub/HubServerLocalAPI";
import {WahaAPIDirectClient} from "../services/impl/waha/WahaAPIDirectClient";
import {useToast} from "primevue/usetoast";
import {WebSocketClient} from "../services/WebSocketService";
import {sleep} from "../services/utils";
import {WahaAPIMockClient} from "../services/impl/waha/WahaAPIMockClient";
import {IWahaAPIClient} from "../services/waha/IWahaAPIClient";
import {useRuntimeConfig} from "nuxt/app";
import {HubServerMockAPI} from "../services/impl/hub/HubServerMockAPI";
import {useI18n} from "vue-i18n";

function filterSessions(sessions) {
    // Group by session name and me.id to identify "theSame" sessions
    const groupedSessions = lodash.groupBy(sessions, session => `${session.name}`);

    // The result array
    const filteredSessions = [];

    // Iterate over each group
    for (const key in groupedSessions) {
        const group = groupedSessions[key];

        // Separate STOPPED and non-STOPPED sessions
        const stoppedSessions = group.filter(session => session.status === "STOPPED");
        const nonStoppedSessions = group.filter(session => session.status !== "STOPPED");

        if (nonStoppedSessions.length > 0) {
            // If there are non-STOPPED sessions, choose all non-STOPPED session
            filteredSessions.push(...nonStoppedSessions);
        } else {
            // If all are STOPPED, include all
            filteredSessions.push(...stoppedSessions);
        }
    }
    return filteredSessions;
}

function loadHideDuplicatedSessions() {
    try {
        return JSON.parse(localStorage.getItem("sessions.hideDuplicated")) || false
    } catch (e) {
        localStorage.removeItem("sessions.hideDuplicated")
        return false
    }
}

export function saveHideDuplicatedSessions(value) {
    localStorage.setItem("sessions.hideDuplicated", JSON.stringify(value))
}


export const useServerStore = defineStore('serverStore', () => {
    const toast = useToast();
    const config = useRuntimeConfig()
    const { t } = useI18n();

    let hubServerAPI: IHubServerAPI
    let wahaAPIClient: IWahaAPIClient

    if (config.public.mockData) {
        // Mock
        hubServerAPI = new HubServerMockAPI()
        wahaAPIClient = new WahaAPIMockClient()
    } else {
        // Local, Dashboard
        hubServerAPI = new HubServerLocalAPI()
        wahaAPIClient = new WahaAPIDirectClient(hubServerAPI)
    }

    const wahaAPI = new WahaAPI(wahaAPIClient)
    const latestVersion = ref(undefined)
    const refreshing = ref(false)
    const wahaGithubAPI = new WahaGlobalVersionAPI()

    const servers = ref<ServerInfo[]>([])
    const sessions = reactive(new Map<string, Session[]>())
    let websocketClients: Map<string, WebSocketClient> = new Map()

    const hideDuplicatedSessions = ref(loadHideDuplicatedSessions())

    async function fetchServers() {
        const data = await hubServerAPI.list()
        servers.value = data.map(server => reactive(server))
    }

    function connectWebSockets() {
        // Disconnect clients
        websocketClients.forEach(client => {
            client.stop()
        })
        websocketClients.clear()

        servers.value.forEach(server => {
            const client = new WebSocketClient(server, ['session.status'])
            websocketClients.set(server.id, client)
            client.connect()
            client.on('event', (data: any) => {
                    if (data.event !== 'session.status') {
                        return
                    }
                    const status = data.payload.status
                    const me = data.me
                    const sessionName = data.session
                    const session = sessions.get(server.id)?.find(session => session.name === sessionName)
                    if (!session) {
                        console.log(t('serverStore.sessionNotFound', { sessionName, serverName: server.name }))
                        refresh()
                        return
                    }
                    session.status = status
                    if (me) {
                        session.me = me
                    }
                }
            )
        })
    }

    async function fetchLatestWAHAVersion() {
        if (latestVersion.value) {
            return
        }
        const version = await wahaGithubAPI.getLatestVersion()
        latestVersion.value = version || latestVersion.value
    }

    async function refreshServer(id: string) {
        const server = servers.value.find(server => server.id === id)
        if (!server) {
            return
        }
        const requests = [
            fetchVersion(server),
            fetchSessions(server.id)
        ]
        fetchStatus(server)
        // Await all, set connected based on the result
        try {
            await Promise.all(requests)
            server.connected = true
        } catch (e) {
            server.connected = false
            toast.add({
                severity: 'error',
                summary: t('serverStore.connectionFailed'),
                detail: t('serverStore.serverNotConnected', { 
                    serverName: server.name, 
                    serverUrl: server.connection.url 
                }),
                life: 3000
            });
            console.error(t('serverStore.failedToRefreshServer', { serverId: id }), e)
        }
    }

    async function fetchSessions(id: string) {
        sessions.set(id, await wahaAPI.getSessions(id))
    }

    async function fetchVersion(server: ServerInfo) {
        server.version = await wahaAPI.getServerVersion(server.id)
    }

    async function fetchStatus(server: ServerInfo) {
        server.status = await wahaAPI.getServerStatus(server.id)
    }

    async function _refresh() {
        fetchLatestWAHAVersion()
        refreshing.value = true
        await fetchServers()
        connectWebSockets()
        const requests = []
        for (const server of servers.value) {
            requests.push(refreshServer(server.id))
        }
        try {
            await Promise.all(requests)
        } finally {
            refreshing.value = false
        }
    }

    const refresh = lodash.debounce(_refresh, 1_000)

    async function addServer(server: ServerInfo) {
        await hubServerAPI.add(server)
        await refresh()
    }

    async function stopServer(server: ServerInfo, force: boolean) {
        await wahaAPI.stopServer(server.id, force)
        await sleep(2000)
        refresh()
    }

    async function deleteServer(id: string) {
        await hubServerAPI.remove(id)
        sessions.delete(id)
        await refresh()
    }

    async function editServer(id: string, server: ServerInfo) {
        await hubServerAPI.edit(id, server)
        await refresh()
    }

    function getServer(id: string) {
        return servers.value.filter(server => server.id === id)?.[0]
    }

    async function createSession(id: ServerId, body: SessionStartRequest) {
        const result = await wahaAPI.createSession(id, body)
        refresh()
        return result
    }

    async function updateSession(id: ServerId, name: string, config: SessionConfig) {
        await wahaAPI.updateSession(id, name, config)
        refresh()
    }

    async function deleteSession(id: ServerId, name: string) {
        await wahaAPI.deleteSession(id, name)
        refresh()
    }


    async function startSession(id: ServerId, name: string): Promise<void> {
        await wahaAPI.startSession(id, name)
        refresh()
    }

    async function stopSession(id: ServerId, sessionName: string): Promise<void> {
        await wahaAPI.stopSession(id, sessionName)
        refresh()
    }

    async function restartSession(id: ServerId, sessionName: string): Promise<void> {
        await wahaAPI.restartSession(id, sessionName)
        refresh()
    }

    async function logoutSession(id: ServerId, sessionName: string): Promise<void> {
        await wahaAPI.logoutSession(id, sessionName)
        refresh()
    }

    async function getSession(serverId: ServerId, sessionName: string): Promise<any> {
        return wahaAPI.getSession(serverId, sessionName)
    }

    async function getScreenshot(serverId: ServerId, sessionName: string): Promise<string> {
        return wahaAPI.getScreenshot(serverId, sessionName)
    }

    async function getQR(serverId: ServerId, sessionName: string): Promise<string> {
        return wahaAPI.getQR(serverId, sessionName)
    }

    async function getPasskeyChallenge(serverId: ServerId, sessionName: string): Promise<any> {
        return wahaAPI.getPasskeyChallenge(serverId, sessionName)
    }

    async function submitPasskey(serverId: ServerId, sessionName: string, assertion: any): Promise<void> {
        return wahaAPI.submitPasskey(serverId, sessionName, assertion)
    }

    async function getPasskeyConfirmation(serverId: ServerId, sessionName: string): Promise<any> {
        return wahaAPI.getPasskeyConfirmation(serverId, sessionName)
    }

    async function confirmPasskey(serverId: ServerId, sessionName: string): Promise<void> {
        return wahaAPI.confirmPasskey(serverId, sessionName)
    }

    async function getChatsOverview(serverId: ServerId, sessionName: string,
                                    limit: number,
                                    offset?: number,
                                    merge?: boolean,
                                    addressing?: string,
    ): Promise<string> {
        return wahaAPI.getChatsOverview(serverId, sessionName, limit, offset, merge, addressing)
    }

    async function getChatsMessages(
        serverId: ServerId, sessionName: string,
        chatId: string,
        limit: number,
        offset: number,
        media: boolean,
        merge?: boolean,
    ): Promise<string> {
        return wahaAPI.getChatsMessages(serverId, sessionName, chatId, limit, offset, media, merge)
    }

    async function getLabels(serverId: ServerId, sessionName: string): Promise<Label[]> {
        return wahaAPI.getLabels(serverId, sessionName)
    }

    async function getChatLabels(serverId: ServerId, sessionName: string, chatId: string): Promise<Label[]> {
        return wahaAPI.getChatLabels(serverId, sessionName, chatId)
    }

    async function setChatLabels(serverId: ServerId, sessionName: string, chatId: string, labelIds: string[]): Promise<void> {
        return wahaAPI.setChatLabels(serverId, sessionName, chatId, labelIds)
    }

    async function getGroupParticipants(serverId: ServerId, sessionName: string, groupId: string): Promise<GroupParticipant[]> {
        return wahaAPI.getGroupParticipants(serverId, sessionName, groupId)
    }

    async function getGroupParticipantTags(serverId: ServerId, sessionName: string, groupId: string): Promise<GroupParticipantTag[]> {
        return wahaAPI.getGroupParticipantTags(serverId, sessionName, groupId)
    }

    async function getGroupParticipantTag(serverId: ServerId, sessionName: string, groupId: string, participantId: string): Promise<GroupParticipantTag> {
        return wahaAPI.getGroupParticipantTag(serverId, sessionName, groupId, participantId)
    }

    async function getMyGroupParticipantTag(serverId: ServerId, sessionName: string, groupId: string): Promise<GroupParticipantTag> {
        return wahaAPI.getMyGroupParticipantTag(serverId, sessionName, groupId)
    }

    async function setMyGroupParticipantTag(serverId: ServerId, sessionName: string, groupId: string, tag: string): Promise<boolean> {
        return wahaAPI.setMyGroupParticipantTag(serverId, sessionName, groupId, tag)
    }

    async function findPNByLid(serverId: ServerId, sessionName: string, lid: string): Promise<{ lid: string, pn: string | null }> {
        return wahaAPI.findPNByLid(serverId, sessionName, lid)
    }

    async function findLIDByPhoneNumber(serverId: ServerId, sessionName: string, phoneNumber: string): Promise<{ lid: string | null, pn: string }> {
        return wahaAPI.findLIDByPhoneNumber(serverId, sessionName, phoneNumber)
    }

    async function getChatMessage(
        serverId: ServerId,
        sessionName: string,
        messageId: string,
        chatId: string = 'all',
    ): Promise<any> {
        return wahaAPI.getChatMessage(serverId, sessionName, messageId, chatId)
    }

    async function readChatMessages(
        serverId: ServerId,
        sessionName: string,
        chatId: string,
        options?: { messages?: number, days?: number },
    ): Promise<string> {
        return wahaAPI.readChatMessages(serverId, sessionName, chatId, options)
    }

    async function sendImage(serverId: ServerId, sessionName: string, chatId: string, file: MediaFile, caption?: string): Promise<any> {
        return wahaAPI.sendImage(serverId, sessionName, chatId, file, caption)
    }

    async function sendVideo(serverId: ServerId, sessionName: string, chatId: string, file: MediaFile, caption?: string): Promise<any> {
        return wahaAPI.sendVideo(serverId, sessionName, chatId, file, caption)
    }

    async function sendVoice(serverId: ServerId, sessionName: string, chatId: string, file: MediaFile): Promise<any> {
        return wahaAPI.sendVoice(serverId, sessionName, chatId, file)
    }

    async function sendFile(serverId: ServerId, sessionName: string, chatId: string, file: MediaFile, caption?: string): Promise<any> {
        return wahaAPI.sendFile(serverId, sessionName, chatId, file, caption)
    }

    async function sendText(
        serverId: ServerId,
        sessionName: string,
        chatId: string,
        text: string,
    ): Promise<string> {
        return wahaAPI.sendText(serverId, sessionName, chatId, text)
    }

    async function getProxyInfo(serverId: ServerId, sessionName: string | null, body: any): Promise<any> {
        return wahaAPI.getProxyInfo(serverId, sessionName, body)
    }

    async function probeProxyConnect(serverId: ServerId, sessionName: string | null, body: any): Promise<any> {
        return wahaAPI.probeProxyConnect(serverId, sessionName, body)
    }

    async function probeProxyExitIp(serverId: ServerId, sessionName: string | null, body: any): Promise<any> {
        return wahaAPI.probeProxyExitIp(serverId, sessionName, body)
    }

    async function probeProxyHttp(serverId: ServerId, sessionName: string | null, body: any): Promise<any> {
        return wahaAPI.probeProxyHttp(serverId, sessionName, body)
    }

    async function probeProxyWebSocket(serverId: ServerId, sessionName: string | null, body: any): Promise<any> {
        return wahaAPI.probeProxyWebSocket(serverId, sessionName, body)
    }

    async function getPairingCode(serverId: ServerId, sessionName: string, phone): Promise<string> {
        return wahaAPI.getPairingCode(serverId, sessionName, phone)
    }

    async function getServerEnvironment(serverId: ServerId, all: boolean): Promise<any> {
        return wahaAPI.getServerEnvironment(serverId, all)
    }

    async function getContact(serverId: ServerId, sessionName: string, contactId: string): Promise<any> {
        return wahaAPI.getContact(serverId, sessionName, contactId)
    }

    async function getProfilePicture(serverId: ServerId, sessionName: string, contactId: string): Promise<string> {
        return wahaAPI.getProfilePicture(serverId, sessionName, contactId)
    }

    async function callServerAPI(serverId: ServerId, request: any) {
        return wahaAPI.call(serverId, request)
    }

    // Apps API
    async function getApps(serverId: ServerId, sessionName: string) {
        return wahaAPI.getApps(serverId, sessionName)
    }

    async function createApp(serverId: ServerId, app: any) {
        return wahaAPI.createApp(serverId, app)
    }

    async function updateApp(serverId: ServerId, app: any) {
        return wahaAPI.updateApp(serverId, app)
    }

    async function deleteApp(serverId: ServerId, appId: string) {
        return wahaAPI.deleteApp(serverId, appId)
    }

    async function purgeApp(serverId: ServerId, appId: string) {
        return wahaAPI.purgeApp(serverId, appId)
    }

    async function getAppChatWootLocales(serverId: ServerId) {
        return wahaAPI.getAppChatWootLocales(serverId)
    }

    // API Keys
    async function getApiKeys(serverId: ServerId) {
        return wahaAPI.getApiKeys(serverId)
    }

    async function createApiKey(serverId: ServerId, body: ApiKeyRequest) {
        return wahaAPI.createApiKey(serverId, body)
    }

    async function updateApiKey(serverId: ServerId, id: string, body: ApiKeyRequest) {
        return wahaAPI.updateApiKey(serverId, id, body)
    }

    async function deleteApiKey(serverId: ServerId, id: string) {
        return wahaAPI.deleteApiKey(serverId, id)
    }

    const allSessions = computed(() => {
            const result = new Array<Session>()
            sessions.forEach((value, key) => {
                const server = getServer(key)
                const sessions = value.map(session => {
                    const data = lodash.cloneDeep(session)
                    data.server = server
                    return data
                })
                result.push(...sessions)
            })
            return result
        }
    )

    const visibleSessions = computed(() => {
        if (!hideDuplicatedSessions.value) {
            return allSessions.value
        }

        return filterSessions(allSessions.value)
    })

    const visibleSessionsByServer = computed(() => {
        return lodash.groupBy(visibleSessions.value, session => session.server.id)
    })

    return {
        servers,
        sessions,
        allSessions,
        refresh,
        refreshing,
        addServer,
        deleteServer,
        editServer,
        getServer,
        stopServer,
        createSession,
        updateSession,
        getProxyInfo,
        probeProxyConnect,
        probeProxyExitIp,
        probeProxyHttp,
        probeProxyWebSocket,
        deleteSession,
        startSession,
        stopSession,
        restartSession,
        logoutSession,
        getSession,
        getScreenshot,
        getQR,
        getPasskeyChallenge,
        submitPasskey,
        getPasskeyConfirmation,
        confirmPasskey,
        getChatsOverview,
        getChatsMessages,
        getLabels,
        getChatLabels,
        setChatLabels,
        getGroupParticipants,
        getGroupParticipantTags,
        getGroupParticipantTag,
        getMyGroupParticipantTag,
        setMyGroupParticipantTag,
        findPNByLid,
        findLIDByPhoneNumber,
        getChatMessage,
        readChatMessages,
        sendImage,
        sendVideo,
        sendVoice,
        sendFile,
        sendText,
        getPairingCode,
        getContact,
        getProfilePicture,
        getServerEnvironment,
        callServerAPI,
        // Apps API
        getApps,
        createApp,
        updateApp,
        deleteApp,
        purgeApp,
        getAppChatWootLocales,
        // API Keys
        getApiKeys,
        createApiKey,
        updateApiKey,
        deleteApiKey,
        // Version
        latestVersion,
        hideDuplicatedSessions,
        visibleSessions,
        visibleSessionsByServer,
    }
})
