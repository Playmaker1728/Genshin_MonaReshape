<template><div ref="panel" class="mona-reshape"></div></template>
<script>
import {mountReshape} from './ui.js'
import {load,local} from './data.js'
import markup from './index.html?reshape-template'
import './style.css'
export default {
 name: 'ReshapePage',
 mounted(){
   this.$refs.panel.innerHTML=markup
   this.refreshReshape=mountReshape(this.$refs.panel,load,local)
   this.refreshReshape()
 },
 activated(){this.refreshReshape?.()},beforeUnmount(){this.refreshReshape?.dispose?.()}
}
</script>
