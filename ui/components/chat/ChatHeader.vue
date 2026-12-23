<script setup>
const props = defineProps({
  chat: Object,
  serverId: String,
  sessionName: String,
  me: Object,
  mePicture: Object,
  fetching: Boolean,
  fetch: Function,
})

import ContactChip from "../sessions/ContactChip.vue";
import ChatLabels from "./ChatLabels.vue";
import ChatInfoDialog from "./ChatInfoDialog.vue";
import {useI18n} from "vue-i18n";

const {t} = useI18n()
const showInfo = ref(false)
const labels = useChatLabels(
    toRef(props, 'serverId'),
    toRef(props, 'sessionName'),
    computed(() => props.chat?.id),
)
</script>

<template>
  <div class="chat-header my-2">
    <div class="chat-header-contact flex align-items-center gap-2 flex-wrap">
      <div
          class="cursor-pointer"
          v-tooltip.bottom="t('chat.info')"
          @click="showInfo = true"
      >
        <ContactChip
            :id="chat.id"
            :name="chat.name"
            :image="chat.picture"
        />
      </div>
      <ChatInfoDialog
          v-model:visible="showInfo"
          :chat="chat"
          :serverId="serverId"
          :sessionName="sessionName"
          :labels="labels"
      />
      <ChatLabels :state="labels" editable/>
    </div>
    <div class="flex justify-content-center align-items-center">
      <RefreshButton
          @click="fetch"
          :refreshing="fetching"
      />
    </div>
    <div class="flex justify-content-end align-items-center">
      <ContactChip
          :name="me?.pushName || me?.id"
          :image="mePicture"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
.chat-header {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 0.5rem;
}
</style>