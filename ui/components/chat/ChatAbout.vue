<script setup>
import {useI18n} from "vue-i18n";
import ChatLabels from "./ChatLabels.vue";

const props = defineProps({
  chat: Object,
  serverId: String,
  sessionName: String,
  labels: Object,
})

const {t} = useI18n()
const toast = useToast()
const store = useServerStore()

const lid = ref(null)
const phoneNumber = ref(null)
const resolving = ref(false)
const contactName = ref(null)

const isGroup = computed(() => !!props.chat?.id?.endsWith('@g.us'))

const rows = computed(() => {
  const id = props.chat?.id
  if (id?.endsWith('@lid') || id?.endsWith('@c.us')) {
    return [
      {label: t('chat.about.lid'), value: lid.value},
      {label: t('chat.group.phoneNumber'), value: phoneNumber.value},
    ]
  }
  return [{label: t('chat.group.id'), value: id}]
})

// The chat has either lid or phone number, resolve the other one
async function resolve() {
  const id = props.chat?.id
  lid.value = id?.endsWith('@lid') ? id : null
  phoneNumber.value = id?.endsWith('@c.us') ? id : null
  if (!lid.value && !phoneNumber.value) return
  resolving.value = true
  try {
    if (lid.value) {
      const result = await store.findPNByLid(props.serverId, props.sessionName, id)
      if (props.chat?.id !== id) return
      phoneNumber.value = result?.pn || null
    } else {
      const result = await store.findLIDByPhoneNumber(props.serverId, props.sessionName, id)
      if (props.chat?.id !== id) return
      lid.value = result?.lid || null
    }
  } catch (e) {
    toast.add({
      severity: 'error',
      summary: t('chat.about.resolveFailedTitle'),
      detail: e?.response?.data?.message || e?.message || String(e),
      life: 5000,
    })
  } finally {
    if (props.chat?.id === id) {
      resolving.value = false
    }
  }
}

watch(() => props.chat?.id, async (id) => {
  await resolve()
  if (props.chat?.id === id) {
    await resolveName()
  }
}, {immediate: true})

// Participants come without a name, the contact can be saved under either id
async function resolveName() {
  const id = props.chat?.id
  contactName.value = null
  if (props.chat?.name) return
  for (const contactId of [lid.value, phoneNumber.value].filter(Boolean)) {
    try {
      const contact = await store.getContact(props.serverId, props.sessionName, contactId)
      if (props.chat?.id !== id) return
      contactName.value = contact?.name || contact?.pushname || contact?.pushName || null
    } catch (e) {
      console.warn('Failed to fetch contact', contactId, e)
    }
    if (contactName.value) return
  }
}

async function copy(value) {
  await navigator.clipboard.writeText(value)
}
</script>

<template>
  <div class="flex flex-column align-items-center gap-3 py-3">
    <Avatar
        :image="chat.picture || undefined"
        :icon="chat.picture ? undefined : (isGroup ? 'pi pi-users' : 'pi pi-user')"
        shape="circle"
        class="chat-about-avatar"
    />
    <div v-if="chat.name || contactName" class="text-xl font-bold text-center">{{ chat.name || contactName }}</div>
    <div class="card chat-about-info w-full px-4 py-3">
      <template v-for="row in rows" :key="row.label">
        <div class="text-color-secondary">{{ row.label }}</div>
        <div class="flex align-items-center gap-1">
          <template v-if="row.value">
            <span style="word-break: break-all">{{ row.value }}</span>
            <Button
                text
                rounded
                size="small"
                icon="pi pi-copy"
                severity="secondary"
                v-tooltip.focus.bottom="{ value: t('ui.copiedToClipboard') }"
                @click="copy(row.value)"
            />
          </template>
          <Skeleton v-else-if="resolving" width="12rem"/>
          <span v-else class="text-color-secondary">{{ t('chat.about.unknown') }}</span>
        </div>
      </template>
      <div class="text-color-secondary">{{ t('chat.about.labels') }}</div>
      <ChatLabels :state="labels" editable/>
    </div>
  </div>
</template>

<style scoped lang="scss">
.chat-about-avatar {
  width: 10rem;
  height: 10rem;

  :deep(.p-avatar-icon) {
    font-size: 5rem;
  }

  :deep(img) {
    object-fit: cover;
  }
}

.chat-about-info {
  max-width: 32rem;
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: 0.25rem 2rem;

  > * {
    min-height: 2.5rem;
    display: flex;
    align-items: center;
  }
}
</style>
