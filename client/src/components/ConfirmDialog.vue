<script setup lang="ts">
import { nextTick, ref, useId, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    description?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
    busy?: boolean;
    error?: string;
  }>(),
  {
    description: '',
    confirmLabel: '确定',
    cancelLabel: '取消',
    danger: false,
    busy: false,
    error: '',
  },
);

const emit = defineEmits<{
  confirm: [];
  cancel: [];
}>();

const dialogRef = ref<HTMLDialogElement | null>(null);
const titleId = useId();
const descriptionId = useId();

function syncDialog(open: boolean) {
  const dialog = dialogRef.value;
  if (!dialog) return;
  if (open && !dialog.open) dialog.showModal();
  if (!open && dialog.open) dialog.close();
}

watch(
  () => props.open,
  async (open) => {
    await nextTick();
    syncDialog(open);
  },
  { immediate: true },
);

function cancel() {
  if (props.busy) return;
  emit('cancel');
}

function onCancel(event: Event) {
  event.preventDefault();
  cancel();
}

function onDialogClick(event: MouseEvent) {
  if (event.target === dialogRef.value) cancel();
}
</script>

<template>
  <dialog
    ref="dialogRef"
    class="confirm"
    :class="{ 'confirm--danger': danger }"
    :aria-labelledby="titleId"
    :aria-describedby="description ? descriptionId : undefined"
    @cancel="onCancel"
    @click="onDialogClick"
  >
    <div class="confirm__panel">
      <h2 :id="titleId" class="confirm__title">{{ title }}</h2>
      <p v-if="description" :id="descriptionId" class="confirm__desc">{{ description }}</p>
      <p v-if="error" class="confirm__error" role="alert">{{ error }}</p>
      <div class="confirm__actions">
        <button
          type="button"
          class="btn btn--ghost btn--sm"
          data-testid="dialog-cancel"
          :disabled="busy"
          autofocus
          @click="cancel"
        >
          {{ cancelLabel }}
        </button>
        <button
          type="button"
          class="btn btn--sm"
          data-testid="dialog-confirm"
          :class="danger ? 'btn--danger' : 'btn--accent'"
          :disabled="busy"
          @click="emit('confirm')"
        >
          {{ busy ? '处理中' : confirmLabel }}
        </button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.confirm {
  width: min(440px, calc(100vw - 32px));
  max-width: none;
  margin: auto;
  padding: 0;
  border: 0;
  border-radius: var(--radius);
  background: transparent;
  color: var(--bone);
}

.confirm::backdrop {
  background: var(--scrim);
  backdrop-filter: blur(5px);
}

.confirm__panel {
  padding: 28px 26px 22px;
  border: 1px solid var(--line-strong);
  border-top: 2px solid var(--accent);
  border-radius: var(--radius);
  background: var(--ink-850);
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.48);
}

.confirm__title {
  color: var(--bone-strong);
  font-family: var(--font-serif);
  font-size: 24px;
  font-weight: 600;
  line-height: 1.35;
}

.confirm__desc {
  margin-top: 12px;
  color: var(--bone-soft);
  font-size: 14px;
  line-height: 1.75;
}

.confirm__error {
  margin-top: 12px;
  color: var(--accent-bright);
  font-size: 13px;
  line-height: 1.6;
}

.confirm__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 24px;
}

@media (max-width: 420px) {
  .confirm__panel {
    padding: 24px 20px 18px;
  }

  .confirm__actions {
    flex-direction: column-reverse;
  }

  .confirm__actions .btn {
    width: 100%;
  }
}
</style>
