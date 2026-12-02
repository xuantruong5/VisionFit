<template>

    <component :is="layout">

        <router-view></router-view>

    </component>

    <AdminNotifyHost />

</template>


<script>
import AdminNotifyHost from './layout/components/Admin/AdminNotifyHost.vue'

export default {

    components: {
        AdminNotifyHost,
    },

    computed: {

        layout() {

            return (
                this.$route.meta.layout
                || 'admin'
            ) + '-layout'

        }

    }

}

</script>