import {ref, type Ref} from 'vue';
import type {ServerId} from '../services/hub/IHubServerAPI';
import {useServerStore} from '../stores/useServerStore';

/**
 * Profile pictures by contact id. Each contact is requested once until reset().
 */
export const useProfilePictures = (serverId: Ref<ServerId>, sessionName: Ref<string>) => {
    const store = useServerStore()
    const pictures = ref<Record<string, string | null>>({})
    let requested = new Set<string>()
    let run = 0

    // One by one - WhatsApp rate limits picture requests. A new call replaces the previous queue
    async function load(ids: string[]) {
        const current = ++run
        for (const id of new Set(ids)) {
            if (requested.has(id)) continue
            requested.add(id)
            let url: string | null = null
            try {
                const result: any = await store.getProfilePicture(serverId.value, sessionName.value, id)
                url = result?.profilePictureURL || null
            } catch (e) {
                console.warn('Failed to fetch profile picture', id, e)
            }
            if (!requested.has(id)) return
            pictures.value[id] = url
            if (current !== run) return
        }
    }

    function reset() {
        run++
        requested = new Set()
        pictures.value = {}
    }

    return {pictures, load, reset}
}
