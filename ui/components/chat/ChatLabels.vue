<script setup>
import {toRef} from "vue";
import LabelTag from "./LabelTag.vue";
import LabelPicker from "./LabelPicker.vue";

const props = defineProps({
  serverId: String,
  sessionName: String,
  chatId: String,
  // useChatLabels() result - pass it to share labels between components
  state: Object,
  editable: Boolean,
})

const {labels, allLabels, saving, loadAll, has, add, remove} = props.state ?? useChatLabels(
    toRef(props, 'serverId'),
    toRef(props, 'sessionName'),
    toRef(props, 'chatId'),
)

function toggle(label) {
  if (has(label)) {
    remove(label)
  } else {
    add(label)
  }
}
</script>

<template>
  <span v-if="labels.length || editable" class="chat-labels flex align-items-center gap-2 flex-wrap">
    <LabelTag
        v-for="label in labels"
        :key="label.id"
        :label="label"
        :removable="editable"
        @remove="remove"
    />
    <LabelPicker
        v-if="editable"
        :labels="allLabels"
        :selected="labels"
        :disabled="saving"
        @open="loadAll"
        @toggle="toggle"
    />
  </span>
</template>
