<template>
  <div class="rotate-handler"></div>
</template>

<script lang="ts" setup>

</script>

<style lang="scss" scoped>
.rotate-handler {
  position: absolute;
  width: 10px;
  height: 10px;
  top: -25px;
  margin-left: -5px;
  border: 1px solid $themeColor;
  background-color: #fff;
  border-radius: 50%;
  cursor: grab;

  &:active {
    cursor: grabbing;
  }

  &::before {
    content: '';
    position: absolute;
    left: 50%;
    top: 10px;
    width: 1px;
    height: 15px;
    margin-left: -0.5px;
    background-color: $themeColor;
  }
}
</style>