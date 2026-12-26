<script setup lang="ts">
import { RouterView } from 'vue-router';
</script>

<template>
  <a class="skip-link" href="#main">跳到主要内容</a>
  <div class="app-backdrop" aria-hidden="true">
    <span class="app-backdrop__beam"></span>
    <span class="app-backdrop__ember"></span>
  </div>
  <div class="app-grain" aria-hidden="true"></div>
  <RouterView />
</template>

<style scoped>
.app-backdrop {
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  background:
    radial-gradient(1100px 760px at 12% -12%, rgba(240, 234, 220, 0.08), transparent 64%),
    linear-gradient(180deg, #0c110d 0%, #090d0a 100%);
}

.app-backdrop__beam {
  position: absolute;
  top: -38%;
  left: 4%;
  width: 42vw;
  height: 115vh;
  background: linear-gradient(180deg, rgba(240, 234, 220, 0.07), transparent 72%);
  filter: blur(26px);
  opacity: 0.75;
  transform: rotate(18deg);
  transform-origin: top center;
}

.app-backdrop__ember {
  position: absolute;
  right: -16%;
  bottom: -28%;
  width: 66vw;
  height: 66vw;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(166, 46, 27, 0.26), transparent 62%);
  filter: blur(18px);
}

.app-grain {
  position: fixed;
  inset: 0;
  z-index: 80;
  pointer-events: none;
  opacity: 0.055;
  background-image: url("./assets/grain.png");
  background-size: 160px 160px;
  mix-blend-mode: soft-light;
}

@media (max-width: 720px) {
  .app-backdrop__beam {
    left: -10%;
    width: 80vw;
  }

  .app-backdrop__ember {
    right: -40%;
    bottom: -10%;
    width: 110vw;
    height: 110vw;
  }
}
</style>
