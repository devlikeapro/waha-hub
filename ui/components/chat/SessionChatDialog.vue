<script setup>

import {sleep} from "../../services/utils";
import ChatMessages from "./ChatMessages.vue";
import ChatHeader from "./ChatHeader.vue";
import ChatList from "./ChatList.vue";
import ChatInputFooter from "./ChatInputFooter.vue";
import GroupMemberTagDialog from "./GroupMemberTagDialog.vue";
import {ClientStatus, WebSocketClient} from "../../services/WebSocketService";
import {ref} from "vue";
import WebSocketStatus from "../events/WebSocketStatus.vue";
import {useI18n} from "vue-i18n";

const {t} = useI18n();

const visible = defineModel("visible");
const session = defineModel("session");

const toast = useToast();
const store = useServerStore()
// none | pn | lid - which id to show for merged @lid and @c.us chats
const mergeMode = ref('lid')
const mergeOverview = computed(() => mergeMode.value !== 'none')
const chatAddressing = computed(() => mergeOverview.value ? mergeMode.value : undefined)
const chats = ref([])
const pending = ref(false)
const chatsOffset = ref(0)
const loadingMoreChats = ref(false)

async function refreshChats() {
  chatsOffset.value = 0
  pending.value = true
  try {
    const data = await store.getChatsOverview(
        session.value.server.id,
        session.value.name,
        10,
        undefined,
        mergeOverview.value,
        chatAddressing.value,
    )
    chats.value = data || []
  } finally {
    pending.value = false
  }
}

async function loadMoreChats() {
  if (loadingMoreChats.value) return
  loadingMoreChats.value = true
  try {
    const nextOffset = chatsOffset.value + 10
    const data = await store.getChatsOverview(
        session.value.server.id,
        session.value.name,
        10,
        nextOffset,
        mergeOverview.value,
        chatAddressing.value,
    )
    if (data && data.length > 0) {
      chatsOffset.value = nextOffset
      chats.value = [...chats.value, ...data]
    }
  } finally {
    loadingMoreChats.value = false
  }
}

const selectedChat = ref(null)
const messages = ref([])

const isGroupChat = computed(() => !!selectedChat.value?.id?.endsWith('@g.us'))
const participantTags = ref(null)
const myTag = ref(null)
const showMyTagDialog = ref(false)
const savingMyTag = ref(false)

const {
  pictures: participantPictures,
  load: loadPictures,
  reset: resetPictures,
} = useProfilePictures(
    computed(() => session.value?.server?.id),
    computed(() => session.value?.name),
)

function fetchParticipantPictures() {
  const participants = messages.value
      .filter((message) => !message.fromMe && message.participant)
      .map((message) => message.participant)
  // Latest messages first
  loadPictures(isGroupChat.value ? participants.reverse() : [])
}

// Tags are requested per participant, the engine resolves lid vs phone number itself
async function fetchParticipantTags() {
  if (!isGroupChat.value) {
    participantTags.value = null
    myTag.value = null
    return
  }
  const groupId = selectedChat.value.id
  const serverId = session.value.server.id
  const sessionName = session.value.name
  const known = participantTags.value || {}
  const participants = [...new Set(
      messages.value
          .filter((message) => !message.fromMe && message.participant)
          .map((message) => message.participant),
  )].filter((participant) => !(participant in known))
  try {
    const [mine, ...tags] = await Promise.all([
      store.getMyGroupParticipantTag(serverId, sessionName, groupId),
      ...participants.map((participant) =>
          store.getGroupParticipantTag(serverId, sessionName, groupId, participant),
      ),
    ])
    // The user may have switched chats while loading
    if (selectedChat.value?.id !== groupId) return
    const byId = {...known}
    participants.forEach((participant, index) => {
      byId[participant] = tags[index]?.tag || null
    })
    participantTags.value = byId
    myTag.value = mine?.tag || null
  } catch (e) {
    // Engines without member tags - keep the chat usable
    console.warn('Failed to load group member tags', e)
    participantTags.value = null
    myTag.value = null
  }
}

function editMyTag() {
  showMyTagDialog.value = true
}

async function saveMyTag(tag) {
  savingMyTag.value = true
  try {
    await store.setMyGroupParticipantTag(session.value.server.id, session.value.name, selectedChat.value.id, tag)
    showMyTagDialog.value = false
    participantTags.value = null
    await fetchParticipantTags()
  } catch (e) {
    toast.add({
      severity: 'error',
      summary: t('chat.tags.updateFailedTitle'),
      detail: e?.response?.data?.message || e?.message || String(e),
      life: 5000,
    })
  } finally {
    savingMyTag.value = false
  }
}

const profilePicture = ref(null)
watch(selectedChat, () => {
  if (!selectedChat.value) {
    return
  }
  participantTags.value = null
  fetchMessages()
})
const fetchingMessages = ref(false)
const loadingEarly = ref(false)
const hasEarlierMessages = ref(true)
const limit = ref(20)
const offset = ref(0)

let client = null
const clientStatus = ref(ClientStatus.DISCONNECTED)

function startClient() {
  const server = store.getServer(session.value.server.id)
  const listenEvents = ['message.any', 'group.v2.participants.tag']
  client = new WebSocketClient(server, listenEvents, session.value.name)
  client.connect()
  clientStatus.value = ClientStatus.CONNECTING
  client.on("open", () => {
    clientStatus.value = ClientStatus.CONNECTED
  })
  client.on("close", () => {
    clientStatus.value = ClientStatus.DISCONNECTED
    restartClient()
  })
  client.on("error", () => {
    clientStatus.value = ClientStatus.ERROR
    restartClient()
  })
  client.on("event", handleEvent)
}

// Lazy cache of "merged" counterpart ids: "123@lid" <-> "123@c.us".
// Filled only on demand (when an event doesn't match the opened chat directly),
// never on chat selection. Only known (non-null) mappings are cached so an
// unknown one gets retried on the next event.
let chatIdAliases = new Map()

async function resolveChatAlias(chatId) {
  const cached = chatIdAliases.get(chatId)
  if (cached) {
    return cached
  }
  const serverId = session.value.server.id
  const sessionName = session.value.name
  let alias = null
  try {
    if (chatId.endsWith('@lid')) {
      const result = await store.findPNByLid(serverId, sessionName, chatId)
      alias = result?.pn || null
    } else if (chatId.endsWith('@c.us')) {
      const result = await store.findLIDByPhoneNumber(serverId, sessionName, chatId)
      alias = result?.lid || null
    }
  } catch (e) {
    console.warn('Failed to resolve lid/pn alias for chat', chatId, e)
    return null
  }
  if (alias) {
    chatIdAliases.set(chatId, alias)
  }
  return alias
}

async function handleEvent(event) {
  if (event.event === 'group.v2.participants.tag') {
    if (event.payload?.group?.id === selectedChat.value?.id) {
      participantTags.value = null
      fetchParticipantTags()
    }
    return
  }
  await sleep(1000)
  refreshChats()
  const chatId = selectedChat.value?.id
  if (!chatId) {
    return
  }
  const from = event.payload?.from
  const to = event.payload?.to
  if (from === chatId || to === chatId) {
    fetchMessages()
    return
  }
  // The overview merges @lid and @c.us chats of the same contact, so the opened
  // chat may be "447@c.us" while the event arrives from "265@lid" (or vice versa).
  const alias = await resolveChatAlias(chatId)
  if (!alias) {
    return
  }
  // The user may have switched chats while we were resolving
  if (selectedChat.value?.id !== chatId) {
    return
  }
  if (from === alias || to === alias) {
    fetchMessages()
  }
}

function restartClient() {
}

function stopClient() {
  client?.stop()
  client = null
  clientStatus.value = ClientStatus.DISCONNECTED
}


function fetchMessages() {
  offset.value = 0
  hasEarlierMessages.value = true
  fetchingMessages.value = true
  store.getChatsMessages(
      session.value.server.id,
      session.value.name,
      selectedChat.value.id,
      limit.value,
      0,
      false,
      mergeOverview.value,
  ).then((data) => {
    messages.value = data.reverse()
    fetchParticipantTags()
    fetchParticipantPictures()
  }).finally(() => {
        fetchingMessages.value = false
      }
  )
}

async function loadEarlyMessages() {
  if (loadingEarly.value) return
  loadingEarly.value = true
  try {
    const nextOffset = offset.value + limit.value
    const data = await store.getChatsMessages(
        session.value.server.id,
        session.value.name,
        selectedChat.value.id,
        limit.value,
        nextOffset,
        false,
        mergeOverview.value,
    )
    if (data.length > 0) {
      offset.value = nextOffset
      messages.value = [...data.reverse(), ...messages.value]
      fetchParticipantTags()
      fetchParticipantPictures()
    } else {
      hasEarlierMessages.value = false
    }
  } finally {
    loadingEarly.value = false
  }
}

function onMergeChange(value) {
  mergeMode.value = value
  refreshChats()
}

function initializeDialog() {
  if (!session.value?.server?.id || !session.value?.name) {
    return;
  }
  mergeMode.value = 'lid'
  chatIdAliases = new Map()
  resetPictures()
  stopClient()
  startClient()
  refreshChats()

  if (!session.value?.me?.id) {
    profilePicture.value = null
    return
  }
  store.getProfilePicture(session.value.server.id, session.value.name, session.value.me.id).then((data) => {
    profilePicture.value = data.profilePictureURL
  })
}

watch(
    () => [visible.value, session.value?.server?.id, session.value?.name],
    ([isVisible, serverId, sessionName], [wasVisible, previousServerId, previousSessionName] = []) => {
      if (!isVisible) {
        selectedChat.value = null
        messages.value = []
        resetPictures()
        stopClient()
        return
      }

      const becameVisible = !wasVisible && isVisible
      const sessionChangedWhileOpen =
          wasVisible && isVisible && (serverId !== previousServerId || sessionName !== previousSessionName)

      if (becameVisible || sessionChangedWhileOpen) {
        initializeDialog()
      }
    }
)

function clickOnChat(chat) {
  selectedChat.value = chat
}

async function sendMedia(type, file, base64, caption) {
  if (!selectedChat.value) return
  const mediaFile = { data: base64, mimetype: file.type, filename: file.name }
  try {
    if (type === 'image') {
      await store.sendImage(session.value.server.id, session.value.name, selectedChat.value.id, mediaFile, caption)
    } else if (type === 'video') {
      await store.sendVideo(session.value.server.id, session.value.name, selectedChat.value.id, mediaFile, caption)
    } else if (type === 'audio') {
      await store.sendVoice(session.value.server.id, session.value.name, selectedChat.value.id, mediaFile)
    } else {
      await store.sendFile(session.value.server.id, session.value.name, selectedChat.value.id, mediaFile, caption)
    }
    await sleep(1000)
    fetchMessages()
  } catch (e) {
    toast.add({
      severity: 'error',
      summary: t('chat.sendFailedTitle'),
      detail: e?.message || String(e),
      life: 5000,
    })
    throw e
  }
}

async function sendText(text) {
  if (!selectedChat.value) {
    return
  }
  try {
    await store.readChatMessages(
        session.value.server.id,
        session.value.name,
        selectedChat.value.id,
    )
  } catch (e) {
    console.warn('Failed to mark chat as read before sending text', e)
    toast.add({
      severity: 'warn',
      summary: t('chat.readFailedTitle'),
      detail: t('chat.readFailedDescription'),
      life: 4000,
    })
  }
  try {
    await store.sendText(session.value.server.id, session.value.name, selectedChat.value.id, text)
    await sleep(1000)
    fetchMessages()
  } catch (e) {
    toast.add({
      severity: 'error',
      summary: t('chat.sendFailedTitle'),
      detail: e?.message || String(e),
      life: 5000,
    })
    throw e
  }
}

const showPromo = ref(false)
</script>

<template>
  <Dialog :dismissableMask="true"
      v-model:visible="visible"
      :modal="true"
      maximizable
      style="width: 90%; height: 90%;"
  >
    <template #header>
      <div>

        <SessionHeader
            :session="session"
        ></SessionHeader>
      </div>
    </template>
    <div class="pb-3 flex">
      <div class="flex align-items-center gap-1">
        <SessionChip
            v-if="session.me"
            :session="session"
            :image="profilePicture"
        >
        </SessionChip>
        <WebSocketStatus :status="clientStatus"></WebSocketStatus>
      </div>
      <div class="m-auto pb-2">
        <div class="text-center">
          <a href="#" @click="showPromo = true">
            <b>{{ t('chat.aboutChatUI') }}</b>
          </a>
        </div>
        <ChatPromo
            style="max-width:50em"
            v-if="showPromo"
            @close="showPromo = false"
        ></ChatPromo>
      </div>
    </div>

    <Splitter style="max-height: 90%">
      <SplitterPanel :size=30 class="flex items-center justify-center">
        <ChatList
            :chats="chats"
            :pending="pending"
            :serverId="session.server.id"
            :sessionName="session.name"
            :merge="mergeMode"
            :loadMoreChats="loadMoreChats"
            :loadingMoreChats="loadingMoreChats"
            @click-on-chat="clickOnChat"
            @refresh-chats="refreshChats"
            @update:merge="onMergeChange"
        ></ChatList>
      </SplitterPanel>
      <SplitterPanel :size=70 class="flex flex-column gap-2 justify-content-between p-2">
        <div class="flex flex-column justify-content-between" style="height: 100%">
          <template v-if="selectedChat">
            <ChatHeader
                :chat="selectedChat"
                :serverId="session.server.id"
                :sessionName="session.name"
                :me="session.me"
                :mePicture="profilePicture"
                :fetch="fetchMessages"
                :fetching="fetchingMessages"
            >
            </ChatHeader>
            <hr>

            <ChatMessages
                :messages="messages"
                :loadEarlier="loadEarlyMessages"
                :loadingEarlier="loadingEarly"
                :hasEarlierMessages="hasEarlierMessages"
                :serverId="session.server.id"
                :sessionName="session.name"
                :participantTags="participantTags"
                :participantPictures="participantPictures"
                :myTag="myTag"
                :editMyTag="isGroupChat ? editMyTag : undefined"
            ></ChatMessages>
            <GroupMemberTagDialog
                v-model:visible="showMyTagDialog"
                :tag="myTag"
                :saving="savingMyTag"
                @save="saveMyTag"
            />

            <ChatInputFooter
                :disabled="!selectedChat || fetchingMessages"
                :sendText="sendText"
                :sendMedia="sendMedia"
            />
          </template>
        </div>
      </SplitterPanel>
    </Splitter>
  </Dialog>

</template>

<style scoped lang="scss">

</style>
